async function init(){
 try{config=await send('getConfig')}catch(_){}
 applyLayoutSizes();
 applyLanguage();
 await load()
}
init()
