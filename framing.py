"""Frame seated speakers from Apple Vision lip landmarks and local audio features."""
from itertools import groupby
from pathlib import Path
from media_tools import media_tool
from statistics import median
import json, math, os, subprocess, tempfile, time

HELPER = Path(__file__).with_name('faces')

def coverage(rows, centers, frames, fps, sample_rate=10.0):
    """Use the occupied seat when the opposite crop has no face for over 1.2 seconds."""
    def occupied(row):
        hits = [any(abs(face[0] - x) < .13 for face in row) for x in centers]
        return hits.index(True) if sum(hits) == 1 else None
    min_run = max(1, round(sample_rate * 1.2))
    runs = []
    pos = 0
    for side, group in groupby(map(occupied, rows)):
        stop = pos + sum(1 for _ in group)
        if side is not None and stop - pos >= min_run:
            a = round(pos * fps / sample_rate)
            b = min(frames, round(stop * fps / sample_rate))
            if a < b:
                runs.append([a, b, side])
        pos = stop
    return runs

def _pearson(xs, ys):
    n = len(xs)
    if n < 4:
        return 0.0
    mx = sum(xs) / n
    my = sum(ys) / n
    num = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    dx = sum((x - mx) ** 2 for x in xs)
    dy = sum((y - my) ** 2 for y in ys)
    if dx <= 1e-12 or dy <= 1e-12:
        return 0.0
    return num / math.sqrt(dx * dy)

def _spread(xs):
    """Standard deviation. statistics.pstdev is exact and 20 times slower."""
    mean = sum(xs) / len(xs)
    return math.sqrt(sum((x - mean) ** 2 for x in xs) / len(xs))

def _boundary_times(words):
    out = []
    for a, b in zip(words, words[1:]):
        gap = b[0] - a[1]
        if a[2].endswith(('.', '?', '!', '…')) or gap >= 0.22 or (a[2].endswith(',') and gap >= 0.12):
            out.append(b[0])
    return out

def _layouts(rows, rate):
    """Find sustained seating changes, ignoring brief extra faces and missed landmarks."""
    window = max(4, round(rate))
    layouts = []
    for i, row in enumerate(rows):
        count = len(row)
        if count < 2 or (layouts and count == len(layouts[-1][1])):
            continue
        if layouts and i - layouts[-1][0] < window:
            continue
        positions = sorted(f[0] for f in row)
        matches = []
        for sample in rows[i:i+window]:
            if len(sample) != count:
                continue
            xs = sorted(f[0] for f in sample)
            if all(abs(a-b) < .09 for a,b in zip(xs, positions)):
                matches.append(xs)
        if len(matches) < .6 * window:
            continue
        centers = [median(col) for col in zip(*matches)]
        # A subset of the previous seats usually means someone turned away.
        if layouts and count < len(layouts[-1][1]) and all(
                min(abs(x-y) for y in layouts[-1][1]) < .09 for x in centers):
            continue
        # The same shot, where one face was missed at first. Another angle moves the seats.
        if layouts and count > len(layouts[-1][1]) and all(
                min(abs(x-y) for y in centers) < .05 for x in layouts[-1][1]):
            layouts[-1] = (layouts[-1][0], centers)
            continue
        layouts.append((i if layouts else 0, centers))
    return layouts


def _same_seats(a, b):
    return len(a) == len(b) and all(abs(x-y) < .09 for x,y in zip(a, b))


def _seating(rows):
    """Return the usual face positions and sizes in one camera shot."""
    counts = [len(row) for row in rows if row]
    if not counts:
        return [], []
    usual = max(set(counts), key=lambda n: (counts.count(n), n))
    seats = list(zip(*(sorted(row) for row in rows if len(row) == usual)))
    return [median(f[0] for f in seat) for seat in seats], [median(f[3] for f in seat) for seat in seats]


def _edit_layouts(rows, edits, fps, rate):
    """Find the seating of each angle in a timeline edit. The cuts are known."""
    ticks = [0] + [t for t in (round(e * rate / fps) for e in edits) if 0 < t < len(rows)]
    ticks = sorted(set(ticks))
    angles = [_seating(rows[a:b]) for a,b in zip(ticks, ticks[1:]+[len(rows)])]
    layouts = []
    for start, (xs, sizes) in zip(ticks, angles):
        for others, other_sizes in angles:
            # The same wide shot with someone turned away. A close-up has a larger face.
            if len(others) > len(xs) > 0 and all(any(
                    abs(x-y) < .09 and .75 < size/other < 1.33 for y,other in zip(others, other_sizes))
                    for x,size in zip(xs, sizes)):
                xs, sizes = others, other_sizes
        # The editor needs two seats per view. Give one person both, and center shots without faces.
        centers = xs*2 if len(xs) == 1 else xs or [.5, .5]
        if not layouts or not _same_seats(layouts[-1][1], centers):
            layouts.append((start, centers))
    return layouts


def _group_plan(rows, frames, fps, words, rate, audio, layouts):
    plans, shots, splits = [], [], []
    for j, (start, centers) in enumerate(layouts):
        stop = layouts[j+1][0] if j+1 < len(layouts) else len(rows)
        first = round(start * fps / rate)
        end = min(frames, round(stop * fps / rate)) if stop < len(rows) else frames
        if first >= end:
            continue
        offset = start / rate
        local_words = [[a-offset,b-offset,t] for a,b,t,*_ in words
                       if b >= offset and a < stop/rate]
        if centers[0] == centers[1]:
            heights = [f[5] for row in rows[start:stop] for f in row if len(f) > 5]
            plan = dict(centers=[round(x, 4) for x in centers], faceY=[round(median(heights), 4) if heights else .28]*2,
                        shots=[[0, 0]], splitShots=[[0, 0]])
        else:
            plan = detect(rows[start:stop], end-first, fps, local_words, rate,
                          audio[start:stop] if audio else None, _positions=centers)
        plans.append(dict(frame=first, centers=plan['centers'], faceY=plan['faceY']))
        for dest, key in ((shots,'shots'), (splits,'splitShots')):
            dest.extend([first+f,s] for f,s in plan[key] if first+f < end)
    widest = max(plans, key=lambda p: len(p['centers']))
    return dict(centers=widest['centers'], faceY=widest['faceY'], layouts=plans,
                reliable=True, shots=shots, splitShots=splits, coverage=[])


def _group_shots(seats, vis, frames, fps, rate, speech):
    """Follow sustained lip motion. A missing face cannot win a new cut."""
    n = len(speech)
    radius = max(1, round(.25 * rate))
    hold = max(2, round(.45 * rate))
    shots = []
    current = candidate = None
    since = 0
    for i in range(n):
        visible = [s for s,seat in enumerate(seats) if seat[i]]
        if not visible:
            candidate = None
            continue
        scores = {s: sum(vis[s][max(0,i-radius):i+radius+1]) for s in visible}
        best = max(scores, key=scores.get)
        if current in visible and (not speech[i] or scores[best] <= 1.3*scores[current]+.001):
            best = current
        if candidate != best:
            candidate, since = best, i
        if best == current or i-since+1 < hold:
            continue
        frame = round(since * fps / rate)
        if shots and (frame >= frames or frame-shots[-1][0] < .65*fps):
            continue
        current = best
        # The editor reserves mode 2 for the legacy stacked shot.
        shots.append([frame if shots else 0, best if best < 2 else best+1])
    return shots or [[0,0]]


def detect(rows, frames, fps, words, sample_rate=10.0, audio=None, *, edits=(), _positions=None):
    legacy = _positions is None
    if legacy:
        layouts = _edit_layouts(rows, edits, fps, sample_rate) if edits and rows else []
        if len(layouts) > 1:
            return _group_plan(rows, frames, fps, words, sample_rate, audio, layouts)
        layouts = _layouts(rows, sample_rate)
        if any(len(xs) > 2 for _,xs in layouts):
            return _group_plan(rows, frames, fps, words, sample_rate, audio, layouts)
        _positions = [.32, .68]
    seats = [[] for _ in _positions]
    for row in rows:
        assigned = [None] * len(seats)
        for face in sorted(row, key=lambda f:f[3]):
            k = int(face[0] >= .5) if legacy else min(range(len(seats)), key=lambda j: abs(face[0]-_positions[j]))
            if len(seats) == 2 or abs(face[0]-_positions[k]) < .12:
                assigned[k] = face
        for seat,face in zip(seats,assigned):
            seat.append(face)
    visible = [[f[0] for f in seat if f] for seat in seats]
    visible_y = [[f[5] for f in seat if f and len(f) > 5] for seat in seats]
    reliable = all(len(xs) >= max(4, len(rows) * .15) for xs in visible)
    centers = [round(median(xs), 4) if xs else fallback for xs, fallback in zip(visible, _positions)]
    face_y = [round(median(ys), 4) if ys else 0.28 for ys in visible_y]

    n = len(rows)
    if not n:
        return dict(centers=centers, faceY=face_y, reliable=False, shots=[[0, 0]], splitShots=[[0, 0]], coverage=[])

    # Mouth aspect ratio (or raw lip height when width is omitted in legacy/test data).
    def mouth(f):
        if not f:
            return None
        if len(f) > 4 and f[4] > 0:
            ow = max(0.12, f[4])
            return (f[1] / ow, f[2] / ow)
        return (f[1], f[2])

    m = [[mouth(f) for f in seat] for seat in seats]
    energies = [a[0] for a in audio] if audio and len(audio) >= n else None
    has_audio = bool(energies)
    e_thr = sorted(energies)[int(n * 0.30)] if has_audio else -99.0

    # Short ~0.45s window for snappy lip velocity + variance without smearing short turns.
    half = max(2, round(sample_rate * 0.22))
    corr_half = max(3, round(sample_rate * 0.38))
    vis = [[0.0] * n for _ in seats]

    for i in range(n):
        lo = max(0, i - half)
        hi = min(n, i + half + 1)
        win_len = hi - lo
        for s in range(len(seats)):
            win = m[s][lo:hi]
            seen = [x for x in win if x is not None]
            if len(seen) < 2:
                continue
            diffs = [abs(win[k][0] - win[k - 1][0]) + 0.35 * abs(win[k][1] - win[k - 1][1])
                     for k in range(1, len(win)) if win[k] is not None and win[k - 1] is not None]
            vel = sum(diffs) / len(diffs) if diffs else 0.0
            sd = _spread([x[0] for x in seen]) + 0.35 * _spread([x[1] for x in seen])
            raw = 0.65 * vel + 0.35 * sd
            cov = min(1.0, len(seen) / max(1.0, 0.60 * win_len))
            val = raw * cov
            if has_audio and energies[i] >= e_thr:
                clo = max(0, i - corr_half)
                chi = min(n, i + corr_half + 1)
                pairs = [(m[s][k][0], energies[k]) for k in range(clo, chi) if m[s][k] is not None]
                if len(pairs) >= 4:
                    c = _pearson([p[0] for p in pairs], [p[1] for p in pairs])
                    if c > 0:
                        val *= (1.0 + 0.40 * c)
            vis[s][i] = val

    # Compute speech activity once in O(N + W) via two-pointer sweep over sorted words.
    sorted_words = sorted(words, key=lambda w: w[0]) if words else []
    in_speech_mask = [True] * n
    if sorted_words:
        in_speech_mask = [False] * n
        wi = 0
        nw = len(sorted_words)
        for i in range(n):
            t = i / sample_rate
            while wi < nw and sorted_words[wi][1] + 0.18 < t:
                wi += 1
            if wi < nw and sorted_words[wi][0] - 0.18 <= t <= sorted_words[wi][1] + 0.18:
                in_speech_mask[i] = True

    if len(seats) > 2:
        shots = _group_shots(seats, vis, frames, fps, sample_rate, in_speech_mask)
        return dict(centers=centers, faceY=face_y, reliable=reliable,
                    shots=shots, splitShots=shots, coverage=[])

    # Joint soft scale (no flat ceiling that collapses active speakers together).
    nz = sorted(x for x in vis[0] + vis[1] if x > 0)
    scale = nz[int(len(nz) * 0.85)] if nz else 0.02
    eps = max(1e-4, scale * 0.22)
    vscore = [(vis[1][i] - vis[0][i]) / (eps + vis[0][i] + vis[1][i]) for i in range(n)]

    # Self-supervised per-clip MFCC voice model trained on high-confidence visual anchor ticks.
    ascore = [0.0] * n
    aud_sep = 0.0
    if has_audio and len(audio[0]) > 1:
        anchors = [[], []]
        for i in range(n):
            if energies[i] < e_thr or seats[0][i] is None or seats[1][i] is None:
                continue
            if vscore[i] < -0.35:
                anchors[0].append(audio[i][1:])
            elif vscore[i] > 0.35:
                anchors[1].append(audio[i][1:])
        if len(anchors[0]) >= 8 and len(anchors[1]) >= 8:
            dim = len(anchors[0][0])
            mu0 = [sum(v[d] for v in anchors[0]) / len(anchors[0]) for d in range(dim)]
            mu1 = [sum(v[d] for v in anchors[1]) / len(anchors[1]) for d in range(dim)]
            var = [max(0.25, 0.5 * (sum((v[d] - mu0[d]) ** 2 for v in anchors[0]) / len(anchors[0]) +
                                    sum((v[d] - mu1[d]) ** 2 for v in anchors[1]) / len(anchors[1])))
                   for d in range(dim)]
            aud_sep = math.sqrt(sum((mu1[d] - mu0[d]) ** 2 / var[d] for d in range(dim)))
            if aud_sep >= 0.45:
                raw_a = [0.0] * n
                for i in range(n):
                    if energies[i] >= e_thr:
                        x = audio[i][1:]
                        llr = sum(((x[d] - mu0[d]) ** 2 - (x[d] - mu1[d]) ** 2) / (2.0 * var[d]) for d in range(dim))
                        raw_a[i] = math.tanh(llr / 3.5)
                rad = max(1, round(sample_rate * 0.13))
                ascore = [sum(raw_a[max(0, i - rad):min(n, i + rad + 1)]) /
                          max(1, min(n, i + rad + 1) - max(0, i - rad)) for i in range(n)]

    # Fuse visual + audio scores per tick.
    base_aud_w = min(0.42, 0.30 * aud_sep) if aud_sep >= 0.45 else 0.0
    scores = []
    for i in range(n):
        if not in_speech_mask[i]:
            scores.append(0.0)
            continue
        both_seen = seats[0][i] is not None and seats[1][i] is not None
        if base_aud_w > 0:
            w_a = base_aud_w if both_seen else min(0.75, base_aud_w * 1.7)
            s = (1.0 - w_a) * vscore[i] + w_a * ascore[i]
        else:
            s = vscore[i]
        scores.append(s)

    # Natural turn boundaries make switching cheap right between utterances, expensive mid-phrase.
    boundaries = _boundary_times(words)
    boundary_ticks = set()
    for bt in boundaries:
        tick = round(bt * sample_rate)
        for off in (-1, 0, 1):
            if 0 <= tick + off < n:
                boundary_ticks.add(tick + off)

    rate_scale = sample_rate / 15.0
    pen_boundary = 0.70 * rate_scale
    pen_mid = 3.20 * rate_scale

    paths = [(0.0, []), (0.0, [])]
    for i, s in enumerate(scores):
        pen = pen_boundary if i in boundary_ticks else pen_mid
        def step(side):
            stay, turn = paths[side], paths[1 - side]
            gain = s if side else -s
            if turn[0] - pen > stay[0]:
                return turn[0] - pen + gain, turn[1] + [(i, side)]
            return stay[0] + gain, stay[1]
        paths = [step(0), step(1)]

    side = int(paths[1][0] > paths[0][0])
    cuts = paths[side][1]
    first = cuts[0][1] ^ 1 if cuts else side
    shots = [[0, first]]
    min_shot = max(1, round(fps * 0.60))
    min_tail = max(1, round(fps * 0.55))

    for tick, which in cuts:
        seconds = tick / sample_rate
        near = min((w[0] for w in words), key=lambda x: abs(x - seconds), default=seconds)
        reply = min(boundaries, key=lambda x: abs(x - seconds), default=None)
        target = near if abs(near - seconds) < 0.25 else seconds
        if reply is not None and -0.40 <= seconds - reply <= 0.85:
            target = reply
        frame = max(0, min(frames, round(target * fps)))
        if shots[-1][1] == which:
            continue
        if frame - shots[-1][0] < min_shot:
            # The previous shot is too short to keep: either cancel the brief excursion
            # or flip the initial shot so we don't get stuck on the wrong speaker.
            if len(shots) > 1:
                shots.pop()
            elif frames - frame >= min_tail:
                shots[0][1] = which
            continue
        if frames - frame < min_tail:
            continue
        shots.append([frame, which])

    cov_runs = coverage(rows, centers, frames, fps, sample_rate)

    # Suggest split-screen (side=2) during sustained simultaneous speech / shared reactions,
    # aligned cleanly to sentence/clause boundaries so cuts never flicker mid-phrase.
    dual = []
    for i in range(n):
        if not in_speech_mask[i] or seats[0][i] is None or seats[1][i] is None:
            dual.append(False)
            continue
        lo_v = min(vis[0][i], vis[1][i])
        hi_v = max(vis[0][i], vis[1][i])
        dual.append(lo_v >= 0.42 * scale and hi_v > 0 and (lo_v / hi_v) >= 0.52)

    min_split_frames = max(min_shot, round(fps * 1.10))
    clause_bounds = sorted(set([0.0] + boundaries + [frames / fps]))
    split_intervals = []
    for c0, c1 in zip(clause_bounds, clause_bounds[1:]):
        i0 = max(0, round(c0 * sample_rate))
        i1 = min(n, max(i0 + 1, round(c1 * sample_rate)))
        if i1 - i0 < max(4, round(sample_rate * 0.50)):
            continue
        frac = sum(dual[i0:i1]) / (i1 - i0)
        if frac >= 0.42:
            a, b = max(0, round(c0 * fps)), min(frames, round(c1 * fps))
            if not any(a < ce and b > cs for cs, ce, _ in cov_runs):
                if split_intervals and a - split_intervals[-1][1] <= round(fps * 0.85):
                    split_intervals[-1][1] = max(split_intervals[-1][1], b)
                else:
                    split_intervals.append([a, b])
    split_intervals = [[a, b] for a, b in split_intervals if b - a >= min_split_frames]

    def build_split_shots(base_shots, intervals):
        if not intervals:
            return [list(s) for s in base_shots]
        pts = {0}
        for f, _ in base_shots:
            pts.add(f)
        for a, b in intervals:
            pts.add(a)
            if b < frames:
                pts.add(b)
        ordered = sorted(p for p in pts if 0 <= p < frames)
        merged = []
        for idx_p, p in enumerate(ordered):
            end_p = ordered[idx_p + 1] if idx_p + 1 < len(ordered) else frames
            if end_p - p < max(1, round(fps * 0.25)) and merged:
                continue
            in_split = any(a <= p < b for a, b in intervals)
            if in_split:
                s = 2
            else:
                s = next((side for f, side in reversed(base_shots) if f <= p), base_shots[0][1])
            if not merged or merged[-1][1] != s:
                merged.append([p, s])
        return merged or [list(s) for s in base_shots]

    split_shots = build_split_shots(shots, split_intervals)

    return dict(
        centers=centers,
        faceY=face_y,
        reliable=reliable,
        shots=shots,
        splitShots=split_shots,
        coverage=cov_runs,
    )

def _atomic_write_bytes(path, data):
    fd, tmp_name = tempfile.mkstemp(prefix='.' + path.name + '.', suffix='.tmp', dir=path.parent)
    tmp = Path(tmp_name)
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(data)
        os.replace(tmp, path)
    except Exception:
        try:
            tmp.unlink()
        except OSError:
            pass
        raise

def _is_finite_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)

def _valid_faces_rows(faces):
    return (isinstance(faces, list) and all(
        isinstance(row, list) and all(
            isinstance(face, list) and len(face) >= 4 and all(_is_finite_num(v) for v in face)
            for face in row
        ) for row in faces
    ))

def _valid_audio_rows(audio):
    if audio is None:
        return True
    if not isinstance(audio, list):
        return False
    if not audio:
        return True
    if not isinstance(audio[0], list) or len(audio[0]) < 1:
        return False
    width = len(audio[0])
    return all(
        isinstance(row, list) and len(row) == width and all(_is_finite_num(v) for v in row)
        for row in audio
    )

def _valid_motion_cache(obj):
    if isinstance(obj, list):
        return _valid_faces_rows(obj)
    if isinstance(obj, dict):
        if not _valid_faces_rows(obj.get('faces')):
            return False
        rate = obj.get('rate', 15.0)
        if isinstance(rate, bool):
            return False
        try:
            r = float(rate)
            if not math.isfinite(r) or r <= 0:
                return False
        except (TypeError, ValueError):
            return False
        if not _valid_audio_rows(obj.get('audio')):
            return False
        return True
    return False

def panel_changes(video, duration=0.0):
    """Count changed luma samples per half of the 30 Hz preview, ignoring codec noise."""
    # Transpose so each panel is contiguous. tblend omits the first frame.
    cmd = [
        media_tool('ffmpeg'), '-nostdin', '-v', 'error', '-i', str(video),
        '-an', '-vf', 'scale=160:90,format=gray,tblend=all_mode=difference,transpose=clock',
        '-fps_mode', 'passthrough', '-f', 'rawvideo', '-']
    panel = 80 * 90
    frame_bytes = panel * 2
    changed = bytes(int(x >= 8) for x in range(256))
    # Leave a gutter for seam bleed from scaling and compression.
    margin = 8 * 90
    timeout = max(90.0, float(duration) * 1.5)
    deadline = time.monotonic() + timeout
    pairs = [(0, 0)]
    with subprocess.Popen(cmd, stdout=subprocess.PIPE) as proc:
        try:
            while True:
                buf = proc.stdout.read(frame_bytes)
                if len(buf) < frame_bytes:
                    break
                pairs.append((
                    buf[margin:panel-margin].translate(changed).count(1),
                    buf[panel+margin:frame_bytes-margin].translate(changed).count(1),
                ))
                if time.monotonic() > deadline:
                    proc.kill()
                    proc.wait()
                    raise subprocess.TimeoutExpired(cmd, timeout)
            rem = max(1.0, deadline - time.monotonic())
            ret = proc.wait(timeout=rem)
            if ret != 0:
                raise subprocess.CalledProcessError(ret, cmd)
        except Exception:
            if proc.poll() is None:
                proc.kill()
                proc.wait()
            raise
    return pairs


def _cached_panel_changes(video, duration):
    """Decoding the whole preview is slow. Repeat it only for a new preview."""
    video = Path(video)
    cache = video.with_name(video.stem + '-panels.json')
    try:
        if cache.stat().st_mtime_ns >= video.stat().st_mtime_ns:
            pairs = json.loads(cache.read_bytes())
            if isinstance(pairs, list) and pairs and all(
                    isinstance(p, list) and len(p) == 2 and all(type(x) is int for x in p) for p in pairs):
                return pairs
    except (OSError, ValueError):
        pass
    pairs = panel_changes(video, duration)
    if not video.is_file():
        return pairs
    try:
        _atomic_write_bytes(cache, json.dumps(pairs, separators=(',', ':')).encode())
    except OSError:
        pass
    return pairs


def align_panel_cuts(plan, video, frames, fps):
    """Avoid showing a held camera or two successive cuts a few frames apart."""
    if plan.get('layouts'):
        return
    if len(plan['shots']) < 2 and len(plan['splitShots']) < 2:
        return
    try:
        changes = _cached_panel_changes(video, frames / fps if fps else 0.0)
    except (OSError, subprocess.SubprocessError):
        return  # Keep the face and audio suggestions if the optional pass fails.

    # A large incoming jump must be bracketed by a stationary incoming panel
    # before the cut and a stationary outgoing panel afterwards. Ordinary pauses
    # in speech or motion in both halves are insufficient.
    switches = [[], []]
    window = 6  # 200 ms on either side at 30 fps.
    for i in range(window+1, len(changes)-window):
        for side in (0,1):
            if changes[i][side] < 360:  # One sixteenth of the sampled panel.
                continue
            before, after = changes[i-window:i], changes[i:i+window]
            if (max(x[side] for x in before) <= 2 and
                max(x[1-side] for x in after) <= 2 and
                sum(x[side] >= 5 for x in after) >= 3):
                switches[side].append(round(i * fps / 30))

    # An edit in a wide interview can change both speakers at once. Require
    # a sharp, isolated spike on BOTH sides to avoid following ordinary motion.
    shared = [min(pair) for pair in changes]
    edits = []
    for i in range(3, len(shared)-3):
        if shared[i] >= 480 and shared[i] > 3*max(shared[i-3:i]+shared[i+1:i+4]):
            edits.append(round(i * fps / 30))

    for key in ('shots', 'splitShots'):
        original = plan[key]
        aligned = [list(shot) for shot in original]
        for j in range(1, len(original)):
            cut, side = original[j]
            end = original[j+1][0] if j+1 < len(original) else frames
            # Only snap to nearby edits (100 ms). Longer offsets are allowed
            # exclusively for a confirmed handoff between held single cameras.
            candidates = [f for f in edits if abs(f-cut) <= round(.1*fps)]
            if not candidates and side != 2 and original[j-1][1] != 2:
                candidates = [f for f in switches[side] if abs(f-cut) <= fps]
            near = [f for f in candidates if
                    f-aligned[j-1][0] >= round(.60*fps) and end-f >= round(.55*fps)]
            if len(near) == 1:
                aligned[j][0] = near[0]
        if aligned != original:
            plan.setdefault('previousCuts', {})[key] = original
            plan[key] = aligned


def snap_to_edits(plan, edits, fps):
    """Move framing changes onto known cuts in the footage.

    Faces reveal a new camera angle up to a second late. Until then the old crop
    would show the wrong part of the new shot.
    """
    def target(frame, before, after, floor):
        near = [e for e in edits if frame-before*fps <= e <= frame+after*fps and e > floor]
        return min(near, key=lambda e: abs(e-frame)) if near else frame

    moved = {}
    layouts = plan.get('layouts') or []
    for previous, layout in zip(layouts, layouts[1:]):
        old = layout['frame']
        new = target(old, 1.0, .1, previous['frame'])
        moved[old] = layout['frame'] = new
    for key in ('shots', 'splitShots'):
        shots = []
        for frame, side in plan[key]:
            if frame in moved:
                frame = moved[frame]
            elif shots:
                frame = target(frame, .3, .3, shots[-1][0])
            # Drop suggestions that fall on or after this cut now that one of them moved.
            shots = [s for s in shots if s[0] < frame]
            shots.append([frame, side])
        plan[key] = shots


def _saved_motion(video):
    try:
        saved = json.loads(video.with_name('motion-v3.json').read_bytes())
        return saved if _valid_motion_cache(saved) else None
    except (OSError, ValueError, TypeError):
        return None


class FaceJob:
    """The running face helper. Its output goes to a file, so it never waits for a reader."""
    def __init__(self, video):
        self.output = tempfile.TemporaryFile()
        try:
            self.process = subprocess.Popen([str(HELPER), str(video)], stdout=self.output)
        except OSError:
            self.output.close()
            raise

    def result(self, timeout):
        code = self.process.wait(timeout)
        if code:
            raise subprocess.CalledProcessError(code, self.process.args)
        self.output.seek(0)
        return self.output.read()

    def stop(self):
        if self.process.poll() is None:
            self.process.kill()
            self.process.wait()
        self.output.close()


def start_faces(video):
    """Start finding faces, unless an earlier load saved them. analyze takes the job."""
    if _saved_motion(video) is not None:
        return None
    try:
        return FaceJob(video)
    except OSError:
        return None  # analyze tries again and reports it.


def analyze(video, d, faces=None):
    parsed = _saved_motion(video)
    if parsed is None:
        dur = d['frames'] / d['fps'] if d.get('frames') and d.get('fps') else 0.0
        job = faces or FaceJob(video)
        try:
            raw = job.result(max(240, round(dur * 2)))
        finally:
            job.stop()
        parsed = json.loads(raw)
        if not _valid_motion_cache(parsed):
            raise ValueError('Invalid motion analysis output.')
        _atomic_write_bytes(video.with_name('motion-v3.json'), raw)
    edits = (d.get('range') or {}).get('edits') or []
    if isinstance(parsed, dict):
        plan = detect(
            parsed.get('faces', []),
            d['frames'],
            d['fps'],
            d['words'],
            sample_rate=float(parsed.get('rate', 15.0)),
            audio=parsed.get('audio'),
            edits=edits,
        )
    else:
        plan = detect(parsed, d['frames'], d['fps'], d['words'], edits=edits)
    align_panel_cuts(plan, video, d['frames'], d['fps'])
    if edits:
        snap_to_edits(plan, edits, d['fps'])
    return plan
