(() => {
  "use strict";
  const nav = document.querySelector(".site-header .nav");
  const menuToggle = nav?.querySelector(".menu-toggle");
  if (!menuToggle || nav.querySelector(".site-share-button")) return;
  const url = "https://danielslaserart.de/";
  const title = "Daniel’s Laser Art";
  const shareData = {title, text:"Deine Idee – mein Handwerk", url};
  const button = document.createElement("button");
  button.type = "button";
  button.className = "site-share-button";
  button.setAttribute("aria-label","Website teilen");
  button.setAttribute("aria-haspopup","dialog");
  button.setAttribute("title","Website teilen");
  button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.7 10.5l6.6-3.9M8.7 13.5l6.6 3.9"/></svg>';
  nav.classList.add("share-enabled");
  menuToggle.before(button);
  const social = document.createElement("div");
  social.className = "site-social-links";
  social.setAttribute("role", "group");
  social.setAttribute("aria-label", "Daniel’s Laser Art in sozialen Medien");
  social.innerHTML = `
    <a class="site-social-link" href="https://www.facebook.com/Daniels.laser.art/" target="_blank" rel="noopener noreferrer" aria-label="Daniel’s Laser Art auf Facebook" title="Facebook">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M14.4 22v-9h3l.45-3.5H14.4V7.25c0-1.02.29-1.72 1.77-1.72H18V2.4c-.32-.04-1.42-.14-2.7-.14-2.67 0-4.5 1.63-4.5 4.63V9.5H8v3.5h2.8v9z"/></svg>
    </a>
    <a class="site-social-link" href="https://instagram.com/daniels.laser.art" target="_blank" rel="noopener noreferrer" aria-label="Daniel’s Laser Art auf Instagram" title="Instagram">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>
    </a>`;
  nav.classList.add("social-enabled");
  button.before(social);

  const dialog = document.createElement("dialog");
  dialog.className = "site-share-dialog";
  dialog.setAttribute("aria-labelledby","site-share-title");
  dialog.innerHTML = `
    <button class="site-share-close" type="button" aria-label="Schließen">×</button>
    <h2 id="site-share-title">Website weiterempfehlen</h2>
    <p>Teile Daniel’s Laser Art mit deinen Freunden.</p>
    <div class="site-share-actions">
      <button class="btn btn-primary" type="button" data-share-link>Link teilen</button>
      <button class="btn btn-secondary" type="button" data-copy-link>Link kopieren</button>
    </div>
    <input class="share-link" type="url" readonly aria-label="Link zur Website" value="https://danielslaserart.de/">
    <p class="site-share-status" role="status" aria-live="polite"></p>
    <details class="site-share-story">
      <summary>Instagram-Story erstellen</summary>
      <p>Story-Bild teilen oder speichern. Anschließend in Instagram eine Story erstellen und den kopierten Link als Link-Sticker hinzufügen.</p>
      <canvas class="site-share-preview" width="1080" height="1920" aria-label="Story-Vorlage mit Daniel’s Laser Art Logo und Slogan"></canvas>
      <div class="site-share-actions">
        <button class="btn btn-primary" type="button" data-share-story disabled hidden>Story-Bild teilen</button>
        <a class="btn btn-secondary" data-save-story download="Daniels-Laser-Art-Story.png" hidden>Story-Bild speichern</a>
      </div>
      <p class="site-share-story-status" role="status">Die Story-Vorlage wird vorbereitet …</p>
    </details>`;
  document.body.append(dialog);

  const status = dialog.querySelector(".site-share-status");
  const input = dialog.querySelector(".share-link");
  const nativeLink = dialog.querySelector("[data-share-link]");
  const close = dialog.querySelector(".site-share-close");
  const story = dialog.querySelector(".site-share-story");
  const storyStatus = dialog.querySelector(".site-share-story-status");
  const storyShare = dialog.querySelector("[data-share-story]");
  const saveStory = dialog.querySelector("[data-save-story]");
  let storyFile, preparingStory = false;
  const feedback = message => { status.textContent = message; };
  async function copyLink() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(url);
      feedback("Link kopiert.");
    } catch {
      input.focus(); input.select();
      try {
        if (document.execCommand("copy")) { feedback("Link kopiert."); return; }
      } catch {}
      feedback("Link markieren und manuell kopieren.");
    }
  }
  nativeLink.addEventListener("click", async () => {
    try {
      if (navigator.share && (!navigator.canShare || navigator.canShare(shareData))) {
        await navigator.share(shareData);
        return;
      }
    } catch (error) {
      if (error?.name === "AbortError") return;
    }
    await copyLink();
  });
  dialog.querySelector("[data-copy-link]").addEventListener("click",copyLink);
  button.addEventListener("click", () => {
    feedback("");
    if (typeof dialog.showModal === "function") dialog.showModal();
    else { dialog.setAttribute("open",""); close.focus(); }
  });
  close.addEventListener("click", () => {
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
    button.focus();
  });
  dialog.addEventListener("click",event=> {
    if (event.target!==dialog) return;
    const rect=dialog.getBoundingClientRect();
    if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom) close.click();
  });

  async function prepareStory() {
    if (storyFile || preparingStory) return;
    preparingStory = true;
    try {
      const canvas = story.querySelector("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas unavailable");
      const logo = new Image();
      await new Promise((resolve,reject) => {
        logo.onload=resolve; logo.onerror=reject;
        logo.src = new URL("assets/images/branding/logo.webp",window.location.origin + "/").href;
      });
      const bg=ctx.createLinearGradient(0,0,1080,1920);
      bg.addColorStop(0,"#321218");bg.addColorStop(.52,"#180b18");bg.addColorStop(1,"#2b1539");
      ctx.fillStyle=bg;ctx.fillRect(0,0,1080,1920);
      const glow=ctx.createRadialGradient(170,420,0,170,420,750);
      glow.addColorStop(0,"#93451c66");glow.addColorStop(1,"#93451c00");
      ctx.fillStyle=glow;ctx.fillRect(0,0,1080,1920);
      ctx.strokeStyle="#ffb34788";ctx.lineWidth=3;ctx.strokeRect(64,96,952,1728);
      const fit=Math.min(300/logo.naturalWidth,300/logo.naturalHeight);
      const w=logo.naturalWidth*fit,h=logo.naturalHeight*fit;
      ctx.drawImage(logo,(1080-w)/2,205+(300-h)/2,w,h);
      ctx.textAlign="center";ctx.textBaseline="middle";
      ctx.fillStyle="#fff4ea";ctx.font="bold 60px sans-serif";
      ctx.fillText("Daniel’s Laser Art",540,580);
      ctx.fillStyle="#ffb347";ctx.fillRect(440,650,200,5);
      const accent=ctx.createLinearGradient(140,0,940,0);
      accent.addColorStop(0,"#fff4ea");accent.addColorStop(.55,"#ffb347");accent.addColorStop(1,"#cf9cff");
      ctx.fillStyle=accent;ctx.font="bold 88px sans-serif";
      ctx.fillText("Deine Idee –",540,820);
      ctx.fillText("mein Handwerk",540,935);
      ctx.fillStyle="#fff4ea";ctx.font="44px sans-serif";
      ctx.fillText("Individuelle Lasergravuren",540,1090);
      ctx.fillText("und personalisierte Geschenke",540,1152);
      ctx.fillStyle="#ffcfab";ctx.font="38px sans-serif";ctx.fillText("Aus Meerane · Mit Liebe gefertigt",540,1280);
      ctx.fillStyle="#fff4ea";ctx.font="bold 50px sans-serif";ctx.fillText("danielslaserart.de",540,1680);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
      if (!blob) throw new Error("image unavailable");
      storyFile=new File([blob],"Daniels-Laser-Art-Story.png",{type:"image/png"});
      saveStory.href=URL.createObjectURL(blob);
      saveStory.hidden=false;
      if(navigator.share && navigator.canShare && navigator.canShare({files:[storyFile]})) {
        storyShare.hidden=false; storyShare.disabled=false;
      }
      storyStatus.textContent="Link kopieren und in der Story als Link-Sticker einsetzen.";
    } catch {
      storyStatus.textContent="Das Story-Bild konnte nicht erstellt werden. Du kannst weiterhin den Website-Link kopieren.";
    } finally { preparingStory=false; }
  }
  story.addEventListener("toggle", () => { if(story.open) prepareStory(); });
  storyShare.addEventListener("click",async()=>{
    if(!storyFile)return;
    try { await navigator.share({files:[storyFile],title}); }
    catch(error) { if(error?.name!=="AbortError") storyStatus.textContent="Bitte das Story-Bild speichern und in Instagram auswählen."; }
  });
})();