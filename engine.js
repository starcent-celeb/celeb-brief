/* Celeb suggestion engine + shared requirements store.
   Stars come from stars.json (a snapshot of the Star × Brand Dashboard master list). */
window.CE = (function(){
  const norm = s => String(s||"").toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g,"");
  const CONFLICT = {
    "Electronics & home appliances": /Consumer Electronics|appliances/i,
    "Real estate": /^Real Estate\|Real Estate/i,
    "FMCG": /^Food & Beverage|Home care|Oral care|Haircare/i,
    "BFSI / Fintech": /^BFSI/i,
    "Automobile": /^Automotive/i,
    "Jewellery": /Jewellery/i,
    "Fashion": /Lifestyle\|(Clothing|Footwear|Sportswear|Innerwear|Accessories)|Apparel/i,
    "Beauty & personal care": /Beauty/i,
    "Food & beverage": /^Food & Beverage/i,
    "Education": /EdTech|University|Education/i
  };
  const SOUTH = ["Telugu","Tamil","Kannada","Malayalam"];
  const CITY_LANG = {"Bengaluru":"Kannada","Chennai":"Tamil","Hyderabad":"Telugu","Kochi":"Malayalam","Mumbai":"Hindi","Delhi NCR":"Hindi"};
  const TIER_WANT = {"Prominent":["A – Superstar"],"A-list":["A – Superstar","B – Star"],"Mid-tier":["C – Established"],"Emerging":["D – Rising","E – Emerging"]};
  const TIER_RANK = {"A – Superstar":5,"B – Star":4,"C – Established":3,"D – Rising":2,"E – Emerging":1};
  const kindOk = (s,k) => {
    switch(k){
      case "South Indian actor": return s.c==="Film" && SOUTH.includes(s.m);
      case "Bollywood actor": return s.c==="Film" && s.m==="Hindi";
      case "Regional actor": return s.c==="Film" && s.m && s.m!=="Hindi";
      case "sportsperson": return s.c==="Sport";
      case "cricketer": return s.c==="Sport";
      case "TV personality": return s.c==="Television";
      case "influencer": return s.c==="Creator";
    }
    return true;
  };
  // budget (₹ crore) from the brief
  function budgetCr(b){
    const u = b.budUnit==="crore" ? 1 : 0.01;
    const mn = b.budMin && b.budMin!=="Open" ? +b.budMin*u : null;
    const mx = b.budMax && b.budMax!=="Open" ? +b.budMax*u : null;
    if (mn!=null && mx!=null && mn>mx) return [mx,mn];
    return [mn,mx];
  }
  const CITY_LANG2 = [[/mumbai|pune|nagpur|nashik|thane|maharashtra/,"Marathi|Hindi"],[/bengaluru|bangalore|mysore|mysuru|mangalore|karnataka/,"Kannada"],[/chennai|coimbatore|madurai|tamil/,"Tamil"],
    [/hyderabad|vizag|visakhapatnam|vijayawada|telangana|andhra/,"Telugu"],[/kochi|cochin|kerala|trivandrum|thiruvananthapuram|kozhikode|calicut/,"Malayalam"],
    [/kolkata|calcutta|bengal/,"Bengali"],[/ahmedabad|surat|vadodara|gujarat/,"Gujarati|Hindi"],[/chandigarh|ludhiana|amritsar|punjab/,"Punjabi|Hindi"],[/bhubaneswar|odisha|orissa/,"Odia|Hindi"],
    [/patna|bihar/,"Bhojpuri|Hindi"],[/delhi|ncr|gurgaon|gurugram|noida|lucknow|jaipur|indore|bhopal|kanpur|uttar pradesh|rajasthan|madhya pradesh|north india/,"Hindi"],
    [/south india|south/,"Telugu|Tamil|Kannada|Malayalam"],[/east india|north ?east|assam|guwahati/,"Bengali|Hindi"],[/west india/,"Hindi|Marathi|Gujarati"]];
  const AFFINITY = { // which star types a category usually works with
    "Jewellery":["Film","Television","Creator"], "Fashion":["Film","Creator","Television"], "Beauty & personal care":["Film","Creator","Television"],
    "Automobile":["Sport","Film"], "BFSI / Fintech":["Sport","Film"], "Real estate":["Film","Sport"], "Electronics & home appliances":["Film","Sport","Creator"],
    "FMCG":["Film","Television","Sport"], "Food & beverage":["Film","Sport","Creator"], "Education":["Sport","Creator","Film"] };
  function regionLangs(b){
    const r = b.regionType||"", x = String(b.regionTxt||"").toLowerCase();
    if (r==="Pan India") return {pan:true, langs:[]};
    const langs = [];
    for (const [re,l] of CITY_LANG2) if (re.test(x)) langs.push(...l.split("|"));
    if (!langs.length && b.loc && CITY_LANG[b.loc]) return {pan:false, langs:[CITY_LANG[b.loc]], weak:true};
    return {pan:false, langs:[...new Set(langs)]};
  }
  function recommend(b, stars, limit){
    limit = limit || 25;
    const refs = String(b.names||"").split(/\n|,/).map(x=>norm(x.replace(/^\s*\d+[.)]\s*/,""))).filter(Boolean);
    const genders = b.gender||[]; const kinds = b.kind||[];
    const lo = b.ageLo?+b.ageLo:null, hi = b.ageHi?+b.ageHi:null;
    const [bmin,bmax] = budgetCr(b);
    const conf = CONFLICT[b.category];
    const tierWant = TIER_WANT[b.tier];
    const reg = regionLangs(b);
    const med = b.medium||[]; const mass = med.some(m=>/TVC|ATL|Print|OOH|Radio/.test(m)); const digital = med.includes("Only digital") || (!mass && med.length===0);
    const aff = AFFINITY[b.category]||[];
    // profile of the reference names: their languages and star types
    const refStars = stars.filter(s=>refs.includes(norm(s.n)));
    const refLang = new Set(refStars.map(s=>s.m)), refType = new Set(refStars.map(s=>s.c));
    const out = [];
    for (const s of stars){
      const isRef = refs.includes(norm(s.n));
      if (genders.length===1 && s.g && s.g!==genders[0]) continue;
      if (kinds.length && !kinds.some(k=>kindOk(s,k))) continue;
      if (s.a!=null && ((lo!=null && s.a<lo) || (hi!=null && s.a>hi))) continue;
      if (!s.t && s.f==null) continue;
      let score = 0; const why = []; const flags = [];
      // 1. brand category
      const all = [...(s.cur||[]), ...(s.past||[])];
      const clash = conf ? (s.cur||[]).filter(x=>conf.test(x)) : [];
      const done = conf ? (s.past||[]).filter(x=>conf.test(x)) : [];
      if (clash.length){ score -= 35; flags.push("Already with "+clash.map(x=>x.split("|")[3]).join(", ")); }
      else if (done.length){ score += 12; why.push("Has done "+b.category.toLowerCase()+" before ("+done.map(x=>x.split("|")[3]).slice(0,2).join(", ")+")"); }
      if (aff.length){ const k = aff.indexOf(s.c); if (k===0){ score += 8; } else if (k>0){ score += 5-k; } else score -= 4; }
      // 2. region
      if (reg.pan){
        if (s.m==="Hindi"){ score += 10; why.push("Pan-India (Hindi) reach"); }
        else if ((s.f||0) >= 15){ score += 8; why.push("Pan-India following"); }
        else score -= 4;
        if ((s.f||0) >= 5) score += 4;
      } else if (reg.langs.length){
        if (reg.langs.includes(s.m)){ score += reg.weak?7:16; why.push(s.m+" audience ("+(b.regionTxt||b.loc)+")"); }
        else if (!reg.weak) score -= 6;
      }
      // 3. medium
      const er = s.er!=null ? +s.er : null;
      if (mass){ const r = TIER_RANK[s.t]||0; score += r>=4 ? 8 : r===3 ? 4 : 0; if (r>=4) why.push("Mass-media stature"); }
      if (digital){ if (er!=null && er>=3){ score += 7; why.push("High engagement ("+er+"%)"); } else if (er!=null && er>=1) score += 3; }
      if (b.collab){ if (!s.h){ score -= 10; flags.push("No Instagram handle on file"); } else score += 2; }
      // 4. tier
      if (tierWant){ if (tierWant.includes(s.t)){ score += 12; why.push("Matches tier"); } else if (s.t){ const d = Math.abs((TIER_RANK[s.t]||0) - (TIER_RANK[tierWant[0]]||0)); score += Math.max(-6, 6-5*d); } }
      // 5. budget
      if (bmax!=null && s.v!=null){
        if (s.v <= bmax && (bmin==null || s.v >= bmin*0.4)){ score += 12; why.push("Est. fee fits budget"); }
        else if (s.v < (bmin||0)*0.4){ score += 3; }
        else if (s.v <= bmax*1.3){ score += 4; why.push("Est. fee close to budget"); }
        else { score -= 14; flags.push("Est. fee above budget"); }
      }
      // 6. reach and access
      if (s.f!=null) score += Math.min(8, Math.log10(1+s.f)*5);
      if (s.ag && s.ag.length){ score += 3; why.push("Reachable via "+s.ag.join(", ")); }
      if (s.a==null && (lo!=null || hi!=null)) flags.push("Age not on file");
      // 7. references: a light nudge, plus stars similar to them
      if (isRef){ score += 8; why.unshift("Your reference"); }
      else if (refStars.length && refLang.has(s.m) && refType.has(s.c)) { score += 4; why.push("Similar to your references"); }
      out.push({s, score:Math.round(score*10)/10, why, flags, isRef});
    }
    out.sort((x,y)=>y.score-x.score);
    return out.slice(0, limit);
  }
  const COLS = ["#","Star","Category","Language","Gender","Age","Followers (M)","Fame tier","Est. annual fee (₹ Cr)","Agency","Why","Watch-outs","Instagram"];
  function rows(recs){
    return recs.map((r,i)=>[i+1, r.s.n, r.s.c, r.s.m, r.s.g, r.s.a??"", r.s.f??"", r.s.t||"", r.s.v??"", (r.s.ag||[]).join(", "), r.why.join("; "), r.flags.join("; "), r.s.h?("https://www.instagram.com/"+r.s.h+"/"):""]);
  }
  function csv(recs, brand){
    const q = v => { v = String(v); return /[",\n]/.test(v) ? '"'+v.replace(/"/g,'""')+'"' : v; };
    return [COLS, ...rows(recs)].map(r=>r.map(q).join(",")).join("\n");
  }
  function tsv(recs){ return [COLS, ...rows(recs)].map(r=>r.join("\t")).join("\n"); }
  const esc = s => String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function tableHTML(recs, opts){
    opts = opts || {};
    if (!recs.length) return '<p class="muted">No stars in the master list match these filters. Loosen gender, age or type.</p>';
    return `<div class="scroll"><table class="rec"><thead><tr>${opts.pick?'<th></th>':''}<th>#</th><th>Star</th><th>Type</th><th class="num">Followers</th><th>Tier</th><th class="num">Est. fee</th><th>Agency</th><th>Why / watch-outs</th></tr></thead><tbody>${recs.map((r,i)=>`<tr class="${r.flags.some(f=>f.startsWith("Already"))?'clash':''}">${opts.pick?`<td><input type="checkbox" class="pk" data-n="${esc(r.s.n)}" ${opts.picked&&opts.picked.includes(r.s.n)?'checked':''} aria-label="Pick ${esc(r.s.n)}"></td>`:''}<td>${i+1}</td><td class="nm">${r.s.h?`<a href="https://www.instagram.com/${encodeURIComponent(r.s.h)}/" target="_blank" rel="noopener">${esc(r.s.n)}</a>`:esc(r.s.n)}${r.isRef?' <span class="ref">ref</span>':''}</td><td>${esc([r.s.c,r.s.m,r.s.g,r.s.a!=null?r.s.a+" yrs":""].filter(Boolean).join(" · "))}</td><td class="num">${r.s.f!=null?esc(r.s.f)+"M":"–"}</td><td>${esc(r.s.t||"–")}</td><td class="num">${r.s.v!=null?"₹"+esc(r.s.v)+" Cr":"–"}</td><td>${esc((r.s.ag||[]).join(", ")||"–")}</td><td class="why">${esc(r.why.join("; "))}${r.flags.length?`<div class="flag">${esc(r.flags.join("; "))}</div>`:""}</td></tr>`).join("")}</tbody></table></div>`;
  }
  let STARS = null;
  async function stars(){ if (STARS) return STARS; try{ const r = await fetch("stars.json"); STARS = await r.json(); }catch(e){ STARS = []; } return STARS; }
  return {recommend, csv, tsv, tableHTML, stars, esc, norm, budgetCr};
})();
