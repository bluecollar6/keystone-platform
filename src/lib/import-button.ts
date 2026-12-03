/**
 * The "Send to Estate Vision" browser button.
 *
 * A bookmark the agent clicks while looking at one of their own listings on
 * any site. It runs in the agent's own browser, on the page they already have
 * open: it copies the page's text and the photos showing on it, opens Estate
 * Vision in a new tab, and hands them across. Estate Vision's servers never
 * contact the listing site.
 *
 * The code below is plain JavaScript in a string because it runs on someone
 * else's page, outside this app's build.
 */

export const MAX_BUTTON_PHOTOS = 40;
export const MAX_BUTTON_TEXT = 200_000;

export function importButtonSource(appOrigin: string): string {
  return `(function(){
var APP=${JSON.stringify(appOrigin)},d=document;
if(location.origin===APP){alert("Use this button on a listing page, not inside Estate Vision.");return;}
var w=window.open(APP+"/dashboard/properties?receive=1","_blank");
if(!w){alert("Your browser blocked the Estate Vision tab. Allow pop-ups for this site, then click the button again.");return;}
var root=d.querySelector("main")||d.body;
var text=(root.innerText||root.textContent||"").trim();
if(text.length<1500)text=(d.body.innerText||d.body.textContent||"").trim();
text=text.replace(/\\n{3,}/g,"\\n\\n").slice(0,${MAX_BUTTON_TEXT});
try{navigator.clipboard.writeText(text.slice(0,30000)).catch(function(){});}catch(e){}
var seen={},urls=[];
Array.prototype.forEach.call(d.images,function(img){
  var best=img.currentSrc||img.src,bestW=img.naturalWidth||0;
  (img.getAttribute("srcset")||"").split(",").forEach(function(part){
    var bits=part.trim().split(/\\s+/),m=/^(\\d+)w$/.exec(bits[1]||"");
    if(bits[0]&&m&&+m[1]>bestW){best=bits[0];bestW=+m[1];}
  });
  if(bestW<500||(img.naturalWidth&&img.naturalHeight&&img.naturalHeight<200))return;
  try{best=new URL(best,location.href).href;}catch(e){return;}
  if(!/^https?:/.test(best)||seen[best])return;
  seen[best]=1;urls.push(best);
});
urls=urls.slice(0,${MAX_BUTTON_PHOTOS});
var note=d.createElement("div");
note.style.cssText="position:fixed;z-index:2147483647;top:16px;right:16px;max-width:320px;padding:12px 16px;border-radius:10px;background:#111;color:#fff;font:14px/1.4 system-ui,sans-serif;box-shadow:0 4px 20px rgba(0,0,0,.3)";
note.textContent="Estate Vision: copying this listing…";
d.body.appendChild(note);
var photos=[],skipped=0,target=null,photosDone=false,sent=false;
function send(){
  if(sent||!target||!photosDone)return;
  sent=true;
  target.postMessage({type:"estate-vision-listing",v:1,url:location.href,title:d.title,text:text,photos:photos,skipped:skipped},APP);
  note.textContent="Sent to Estate Vision"+(photos.length?" with "+photos.length+" photo"+(photos.length===1?"":"s"):"")+". Switch to the new tab.";
  setTimeout(function(){note.remove();},6000);
}
window.addEventListener("message",function(e){
  if(e.origin!==APP||!e.data||e.data.type!=="estate-vision-ready")return;
  target=e.source;send();
});
var next=0,active=0;
function pump(){
  if(next>=urls.length&&active===0){photosDone=true;send();return;}
  while(active<4&&next<urls.length){
    (function(u){
      active++;
      fetch(u,{mode:"cors",credentials:"omit"}).then(function(r){return r.ok?r.blob():null;}).then(function(b){
        if(b&&/^image\\//.test(b.type)&&b.size>15000)photos.push(b);else skipped++;
      }).catch(function(){skipped++;}).then(function(){
        active--;note.textContent="Estate Vision: copying photos ("+(photos.length+skipped)+" of "+urls.length+")…";pump();
      });
    })(urls[next++]);
  }
}
pump();
setTimeout(function(){
  if(sent)return;
  photosDone=true;send();
  if(!sent){note.textContent="Estate Vision could not be reached from this page. The listing's text is copied: switch to the Estate Vision tab and paste it into the box.";setTimeout(function(){note.remove();},12000);}
},45000);
})();`;
}

export function importButtonHref(appOrigin: string): string {
  return `javascript:${encodeURIComponent(importButtonSource(appOrigin))}`;
}

export type IncomingListing = { text: string; url?: string; photos: File[]; skipped: number };

/**
 * Check a message that claims to come from the button. It arrives from an
 * arbitrary web page, so every part is treated as untrusted: text is only ever
 * shown in a text box and sent to the assistant as material to read, and
 * photos must be real image files within the usual limits.
 */
export function readIncomingListing(data: unknown, maxPhotoBytes: number): IncomingListing | null {
  if (!data || typeof data !== "object") return null;
  const message = data as Record<string, unknown>;
  if (message.type !== "estate-vision-listing" || message.v !== 1 || typeof message.text !== "string") return null;
  const photos = (Array.isArray(message.photos) ? message.photos : [])
    .filter((item): item is Blob => item instanceof Blob && item.type.startsWith("image/") && item.size <= maxPhotoBytes)
    .slice(0, MAX_BUTTON_PHOTOS)
    .map((blob, index) => {
      const extension = blob.type.split("/")[1]?.replace("jpeg", "jpg").replace(/[^a-z0-9]/g, "") || "jpg";
      return new File([blob], `listing-photo-${index + 1}.${extension}`, { type: blob.type });
    });
  return {
    text: message.text.slice(0, MAX_BUTTON_TEXT),
    url: typeof message.url === "string" && /^https?:\/\//.test(message.url) ? message.url.slice(0, 2000) : undefined,
    photos,
    skipped: typeof message.skipped === "number" && message.skipped > 0 ? Math.floor(message.skipped) : 0,
  };
}
