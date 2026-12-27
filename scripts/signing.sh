#!/bin/bash
# Source this for the code signing identity. The certificate is self-signed and named only "Social Clipper".
# macOS keeps folder permissions across updates only while this SHA-1 stays the same. See docs/releasing.md.
certificate=BBA0CBA32D2D2C6D907167AE71CC80F558E77D8F

# Print the certificate if this Mac has it, or "-" for ad-hoc signing. macOS lists
# self-signed certificates as untrusted, so `find-identity -v` would leave it out.
signing_identity() {
    if grep -Fq "$certificate" <<<"$(security find-identity -p codesigning 2>/dev/null)"; then
        echo "$certificate"
    else
        echo -
    fi
}

check_release_signature() {
    codesign --verify --deep --strict \
        -R="identifier \"local.amiga.SocialClipper\" and certificate leaf = H\"$certificate\"" "$1" || {
        echo "$1 is not signed with the Social Clipper certificate" >&2
        return 1
    }
}
