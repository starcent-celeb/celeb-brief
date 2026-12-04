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
  function recommend(b, stars, limit){
    limit = limit || 25;
    const refs = String(b.names||"").split(/\n|,/).map(x=>norm(x.replace(/^\s*\d+[.)]\s*/,""))).filter(Boolean);
    const genders = b.gender||[]; const kinds = b.kind||[];
    const lo = b.ageLo?+b.ageLo:null, hi = b.ageHi?+b.ageHi:null;
    const [bmin,bmax] = budgetCr(b);
    const conf = CONFLICT[b.category];
    const cityLang = CITY_LANG[b.loc];
    const tierWant = TIER_WANT[b.tier];
    const out = [];
    for (const s of stars){
      const isRef = refs.includes(norm(s.n));
      // hard filters (reference names always pass)
      if (!isRef){
        if (genders.length===1 && s.g && s.g!==genders[0]) continue;
        if (kinds.length && !kinds.some(k=>kindOk(s,k))) continue;
        if (s.a!=null && ((lo!=null && s.a<lo) || (hi!=null && s.a>hi))) continue;
        if (!s.t && s.f==null) continue; // no reach data at all
      }
      let score = 0; const why = []; const flags = [];
      if (isRef){ score += 40; why.push("Named as a reference"); }
      if (tierWant){ if (tierWant.includes(s.t)){ score += 14; why.push("Matches tier"); } else if (s.t){ const d = Math.abs((TIER_RANK[s.t]||0) - (TIER_RANK[tierWant[0]]||0)); score += Math.max(0, 8-4*d); } }
      else score += (TIER_RANK[s.t]||1)*2;
      if (bmax!=null && s.v!=null){
        if (s.v <= bmax && (bmin==null || s.v >= bmin*0.5)){ score += 14; why.push("Est. fee fits budget"); }
        else if (s.v <= bmax*1.3){ score += 6; why.push("Est. fee close to budget"); }
        else { score -= 10; flags.push("Est. fee above budget"); }
      }
      if (cityLang && s.m===cityLang){ score += 8; why.push(cityLang+" audience (shoot city)"); }
      if (s.f!=null) score += Math.min(10, Math.log10(1+s.f)*6);
      if (s.ag && s.ag.length){ score += 4; why.push("Reachable via "+s.ag.join(", ")); }
      if (s.a==null && (lo!=null || hi!=null)) flags.push("Age not on file");
      const clash = conf ? (s.cur||[]).filter(x=>conf.test(x)) : [];
      if (clash.length){ score -= 25; flags.push("Already with "+clash.map(x=>x.split("|")[3]).join(", ")); }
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
