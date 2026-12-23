/* Preserve the existing application's events, data, search and booking links. */
(() => {
  "use strict";
  const doc = document, html = doc.documentElement;
  const q = (s, root=doc) => root.querySelector(s);
  const qa = (s, root=doc) => [...root.querySelectorAll(s)];
  const svgNS = "http://www.w3.org/2000/svg";
  function svg(tag, attrs, label) {
    const node=doc.createElementNS(svgNS, tag);
    for(const [key,val] of Object.entries(attrs)) node.setAttribute(key, String(val));
    if(label !== undefined) node.textContent=label;
    return node;
  }
  function setText(node, value) { if(node) node.textContent=value; }

  function enhanceMap() {
    const map=q(".japan-map"), data=window.WoreluGeography;
    if(!map || !data) return;
    const groups=qa(".region[data-region]",map);
    if(groups.length !== 9 || groups.some(g=>!data[g.dataset.region])) return;
    const counts=()=>Object.fromEntries(qa(".region-row[data-region-go]").map(row=>
      [row.dataset.regionGo,(q(".r-status",row)?.textContent || "").match(/\d+/)?.[0] || ""]));
    const buildLabel=(g, label, count) => {
      const [x,y,ax,ay,name]=label;
      const width=(name.length >= 5 ? 285 : name.length === 4 ? 236 : name.length === 3 ? 192 : 150) + (count ? 88 : 0);
      if(x!==ax || y!==ay) g.append(svg("path",{class:"wr-map-leader",d:`M${ax} ${ay} L${x} ${y}`}));
      const wrapper=svg("g",{class:"wr-map-label",transform:`translate(${x} ${y})`});
      const inner=svg("g",{class:"wr-map-label-in"});
      inner.append(svg("rect",{x:-width/2,y:-39,width,height:78,rx:22}));
      inner.append(svg("text",{x:count?-27:0,y:15,"text-anchor":"middle"},name));
      if(count) {
        inner.append(svg("circle",{cx:width/2-44,cy:0,r:30,class:"wr-map-count"}));
        inner.append(svg("text",{x:width/2-44,y:13,"text-anchor":"middle",class:"wr-map-number"},count));
      }
      wrapper.append(inner);
      g.append(wrapper);
    };
    const c=counts();
    // Label chips were enlarged (see applyLabelScale): move the crowded ones into open sea space so they never overlap.
    const LABEL_POS={tokai:[905,1090],kinki:[700,1270],shikoku:[280,1230],kyushu:[350,1445]};
    for(const g of groups){
      const region=g.dataset.region, cfg=data[region];
      const fragment=doc.createDocumentFragment();
      for(const path of cfg.paths) {
        fragment.append(svg("path",{class:"wr-land",d:path.d, transform:path.inset ?
          "translate(-455,-770)" : "translate(-542.3661,-311.44048)"}));
      }
      const pos=LABEL_POS[region];
      buildLabel(fragment,pos ? [pos[0],pos[1],cfg.label[2],cfg.label[3],cfg.label[4]] : cfg.label,c[region]);
      g.replaceChildren(fragment);
      g.classList.add("wr-geo-region");
    }
    // Shikoku's label sits over Kyushu's landmass: draw Shikoku's group last so its label stays on top.
    const shikokuGroup=groups.find(g=>g.dataset.region==="shikoku");
    if(shikokuGroup && shikokuGroup.parentNode) shikokuGroup.parentNode.append(shikokuGroup);
    // Follow the site's font-size setting (html[data-fs]): scale each label chip around its anchor.
    const applyLabelScale=()=>{
      const fs=parseFloat(getComputedStyle(doc.documentElement).getPropertyValue("--fs")) || 1;
      const s=Math.min(fs*1.25,1.5);
      qa(".wr-map-label-in",map).forEach(el=>el.setAttribute("transform",`scale(${s})`));
    };
    applyLabelScale();
    new MutationObserver(applyLabelScale).observe(doc.documentElement,{attributes:true,attributeFilter:["data-fs"]});
    map.setAttribute("viewBox","-35 -25 1400 1540");
    map.setAttribute("aria-label","地方別 日本地図（地方を選択）");
    map.classList.add("wr-geo");
    const pins=q("#mapPins",map);
    if(pins) pins.setAttribute("display","none"); // Original count locations use schematic coordinates.
    const legend=q(".map-legend");
    if(legend) {
      const note=doc.createElement("small");
      note.className="wr-map-source";
      note.textContent="地図：地方の概略（沖縄は図中の別位置・離島は一部省略）";
      legend.insertAdjacentElement("afterend",note);
    }
    // Existing code regenerates counts on every area selection. Match them without modifying its data.
    const list=q(".region-list");
    if(list) new MutationObserver(()=>{
      const updated=counts();
      for(const g of groups){
        const n=q(".wr-map-number",g);
        if(n && n.textContent!==updated[g.dataset.region]) n.textContent=updated[g.dataset.region];
      }
    }).observe(list,{subtree:true,childList:true,characterData:true});
  }

  function enhanceTop(){
    const hero=q(".hero-photo"), search=q(".search-top");
    if(!hero || !search) return;
    const lead=q(".hero-lead",hero);
    setText(lead,"温泉地と、湯上がりに歩いて行けるラーメン店");
    setText(q(".ippai-lead"),"湯上がりの一杯から、泊まる宿を探す。");
    setText(q("#map .sec-sub"),"地方を選んで、温泉地へ。");
    setText(q(".map-side-title"),"地方から探す");
    const recommend=q(".reco-top"), guide=q("#guide"), about=q("#about");
    if(recommend && about && guide && guide.parentElement===about.parentElement) {
      // The default area guide should not interrupt discovery on the home page.
      about.before(guide);
    }
    // Existing feature router accepts direct hash links. Use the same links and asset references.
    const original=q("#carousel"), track=q("#carTrack"), features=q("#features");
    if(original && track && features){
      const collection=doc.createElement("div"); collection.className="wr-feature-grid";
      for(const slide of qa("a.car-slide[data-feature]",track)){
        const img=q("img",slide), heading=q("h3",slide);
        if(!img || !heading) continue;
        const a=doc.createElement("a"); a.className="wr-feature-card";
        a.href=slide.getAttribute("href"); const thumb=img.cloneNode(true); thumb.loading="lazy"; thumb.decoding="async";
        const text=doc.createElement("span"); text.className="wr-feature-caption";
        const title=doc.createElement("strong"); title.textContent=heading.textContent;
        const arrow=doc.createElement("span"); arrow.className="wr-feature-arrow"; arrow.textContent="特集を見る ›";
        text.append(title,arrow); a.append(thumb,text); collection.append(a);
      }
      if(collection.children.length){
        original.after(collection); original.hidden=true;
        // Stop the old carousel's animation timer through its own interaction handler.
        original.dispatchEvent(new Event("pointerdown",{bubbles:true}));
      }
    }
    const ippai=q(".ippai-card"), media=q(".ippai-media",ippai || doc);
    if(ippai && media) {
      // Keep the existing art and its alt credit. CSS scales it to a meaningful visual.
      const body=q(".ippai-body",ippai), buttons=q(".ippai-btns",ippai);
      if(body && buttons) ippai.append(buttons);
    }
    const mapTitle=q(".map-title");
    if(mapTitle) mapTitle.hidden=true; // Avoid repeating the section heading.
    enhanceMap();
    // Keep the available tutorial, but do not interrupt the first scroll with it.
    const tour=q("#mapTour"), replay=q("#tourReplay"), skip=q("#tourSkip");
    if(tour && replay && skip){
      let manual=false;
      replay.addEventListener("click",()=>{manual=true;},true);
      const onTour=()=>{if(tour.hidden){manual=false;}else if(!manual){skip.click();}};
      new MutationObserver(onTour).observe(tour,{attributes:true,attributeFilter:["hidden"]});
      onTour();
    }
    html.classList.add("wr-enhanced");
  }

  function enhanceDetails() {
    const panel=q("#innPopBody");
    if(!panel) return;
    const update=()=>{
      const bar=q(".inn-pop-bar",panel);
      if(!bar || q(".wr-booking-disclosure",bar)) return;
      const disclosure=doc.createElement("small"); disclosure.className="wr-booking-disclosure";
      disclosure.textContent="PR：楽天トラベルで予約";
      bar.append(disclosure);
    };
    new MutationObserver(update).observe(panel,{subtree:false,childList:true});
    update();
  }

  if(q(".hero-photo")) enhanceTop();
  enhanceDetails();
})();
