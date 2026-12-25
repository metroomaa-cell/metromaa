import{a as e}from"./rolldown-runtime-BWaJ3C7D.js";import{n as t,t as n}from"./jsx-runtime-DApVmHJR.js";import{B as r,D as i,G as a,H as o,K as ee,L as te,N as s,U as ne,V as re,z as c}from"./index-C69uuIfN.js";var l=e(t(),1),u=n(),d=[`০`,`১`,`২`,`৩`,`৪`,`৫`,`৬`,`৭`,`৮`,`৯`],f=[`জানুয়ারি`,`ফেব্রুয়ারি`,`মার্চ`,`এপ্রিল`,`মে`,`জুন`,`জুলাই`,`আগস্ট`,`সেপ্টেম্বর`,`অক্টোবর`,`নভেম্বর`,`ডিসেম্বর`];function p(e){return String(e).replace(/\d/g,e=>d[Number(e)]||e)}function m(e){return`৳`+p(Math.max(0,Math.round(Number(e)||0)).toLocaleString(`en-IN`))}function ie(e){return e?String(e).replace(/^\[[^\]]+\]\s*/g,``).replace(/^গিফট নোট:\s*/i,``).trim():``}function ae(){let e=typeof window<`u`?window.location.hostname.toLowerCase():``;return e.includes(`secrate`)?{name:`SECRATE`,logo:`/uploads/logo_secrate_rich.webp`}:e.includes(`metrroma`)||e.includes(`metromaa`)?{name:`METRROMA`,logo:`/logo_metrroma.png`}:e.includes(`timingboost`)?{name:`TimeBoost`,logo:`/uploads/logo_timeboost.svg`}:{name:`METRROMA`,logo:`/logo_metrroma.png`}}function h({slug:e}){let t=(0,l.useMemo)(()=>ae(),[]),[n,d]=(0,l.useState)(null),[h,g]=(0,l.useState)(!1),[oe,_]=(0,l.useState)(!1),[se,ce]=(0,l.useState)(!1),[le,v]=(0,l.useState)(``),[y,b]=(0,l.useState)(``),[x,S]=(0,l.useState)(t.name),[C,ue]=(0,l.useState)(t.logo),[w,de]=(0,l.useState)(``),[T,fe]=(0,l.useState)(``),[E,pe]=(0,l.useState)(890),D=(0,l.useMemo)(()=>String(e||``).replace(/\/thankyou\/?$/i,``).replace(/^\/+|\/+$/g,``).trim(),[e]),O=(0,l.useMemo)(()=>typeof window>`u`?new URLSearchParams:new URLSearchParams(window.location.search),[]),k=O.get(`id`)||O.get(`orderId`)||``;(0,l.useEffect)(()=>{try{window.scrollTo({top:0,behavior:`instant`})}catch{window.scrollTo(0,0)}if(typeof document<`u`&&!document.getElementById(`lty-premium-fonts`)){let e=document.createElement(`link`);e.id=`lty-premium-fonts`,e.rel=`stylesheet`,e.href=`https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,600;0,700;1,600&family=Hind+Siliguri:wght@400;500;600;700&family=Montserrat:wght@500;600;700&display=swap`,document.head.appendChild(e)}},[]),(0,l.useEffect)(()=>{let e=null;try{let t=sessionStorage.getItem(`last_landing_order`);if(t){let n=JSON.parse(t);(!k||n.id===k||String(n.id||``).includes(k))&&(e=n)}}catch{}e&&(d(e),e.storeWa&&v(String(e.storeWa).replace(/[^0-9]/g,``)),e.storePhone&&b(e.storePhone)),k&&(!e||!e.address||!e.items?.[0]?.image)&&(e||g(!0),fetch(`/api/orders/public/${encodeURIComponent(k)}`).then(e=>e.ok?e.json():null).then(e=>{e&&e.id&&d(t=>({...t||{},...e}))}).catch(()=>{}).finally(()=>g(!1)))},[k]);let A=(0,l.useRef)(!1),j=(0,l.useRef)(!1),[M,me]=(0,l.useState)(()=>{let e=typeof window<`u`?window.__LANDING_TRACKING__:null;return{awId:String(e?.googleAdsId||``).trim(),label:String(e?.googleAdsPurchaseLabel||``).trim()}}),[N,P]=(0,l.useState)([]),[F,I]=(0,l.useState)(``),[L,he]=(0,l.useState)(``),[ge,R]=(0,l.useState)(!1);(0,l.useEffect)(()=>{let e=k||n?.id||``;e&&fetch(`/api/orders/public/${encodeURIComponent(e)}/upsell-offers`).then(e=>e.ok?e.json():null).then(e=>{e?.ok&&e.eligible&&Array.isArray(e.offers)&&P(e.offers)}).catch(()=>{})},[k,n?.id]);let _e=async e=>{let t=k||n?.id||``;if(t&&!F){I(e.offerId);try{let n=await(await fetch(`/api/orders/public/${encodeURIComponent(t)}/upsell`,{method:`POST`,headers:{"Content-Type":`application/json`},body:JSON.stringify({offerId:e.offerId,productId:e.productId})})).json();n?.ok&&n.order&&(d(e=>({...e||{},...n.order})),P(t=>t.filter(t=>t.offerId!==e.offerId)),he(`✓ "${e.title}" আপনার একই পার্সেলে যোগ হয়েছে (৳০ এক্সট্রা ডেলিভারি)!`))}finally{I(``)}}};(0,l.useEffect)(()=>{D&&fetch(`/api/landings/${encodeURIComponent(D)}?slim=1`).then(e=>e.ok?e.json():null).then(e=>{if(e){if(e.whatsapp&&v(String(e.whatsapp).replace(/[^0-9]/g,``)),e.phone&&b(e.phone),de(e.title||e.productTitle||e.headline||``),fe(e.heroImage||e.mainImage||e.packages&&e.packages[0]?.image||``),(e.offerPrice||e.price)&&pe(Number(e.offerPrice||e.price)||890),e.fbPixelId){let t=String(e.fbPixelId).trim();e.pixelMode!==`both`&&a([t]),c(t)}if(e.ttkPixelId&&ne(String(e.ttkPixelId).trim()),e.gtmId&&re(String(e.gtmId).trim()),e.gaId&&r(String(e.gaId).trim()),e.googleAdsId){let t=String(e.googleAdsId).trim(),n=String(e.googleAdsPurchaseLabel||``).trim();o(t),me({awId:t,label:n})}}}).catch(()=>{}),i().then(e=>{e.whatsapp&&v(t=>t||String(e.whatsapp).replace(/[^0-9]/g,``)),e.phone&&b(t=>t||e.phone),e.logo&&!C&&ue(e.logo),e.fbPixelId&&!window.__LANDING_TRACKING__?.hasCustomTracking&&c(String(e.fbPixelId).trim());let t=typeof window<`u`?window.location.hostname.toLowerCase():``;t.includes(`secrate`)?S(`SECRATE`):t.includes(`metrroma`)||t.includes(`metromaa`)?S(`METRROMA`):t.includes(`timingboost`)?S(`TimeBoost`):e.storeName&&e.storeName!==`dot.`&&e.storeName!==`Dot Store`&&S(e.storeName)}).catch(()=>{})},[D]);let z=n?.id||k||`DOT-PENDING`,ve=()=>{let e=z,t=()=>{_(!0),setTimeout(()=>_(!1),1800)};navigator.clipboard&&navigator.clipboard.writeText?navigator.clipboard.writeText(e).then(t).catch(()=>B(e,t)):B(e,t)},B=(e,t)=>{let n=document.createElement(`textarea`);n.value=e,n.style.position=`fixed`,n.style.opacity=`0`,document.body.appendChild(n),n.select();try{document.execCommand(`copy`),t()}catch{}document.body.removeChild(n)},V=(0,l.useMemo)(()=>{if(n?.area===`inside`)return!0;if(n?.area===`outside`)return!1;let e=String(n?.district||n?.address||``).toLowerCase();return e.includes(`ঢাকা`)||e.includes(`dhaka`)},[n?.area,n?.district,n?.address]),H=(0,l.useMemo)(()=>{let e=new Date,t=t=>{let n=new Date(e.getTime()+t*864e5);return`${p(n.getDate())} ${f[n.getMonth()]}`};return V?`আগামীকাল, ${t(1)} (২৪ ঘণ্টার মধ্যে)`:`${t(2)} – ${t(3)} (৪৮–৭২ ঘণ্টায়)`},[V]),ye=(0,l.useMemo)(()=>{let e=n?.createdAt?new Date(n.createdAt):new Date;return isNaN(e.getTime())?`আজ`:`${p(e.getDate())} ${f[e.getMonth()]} ${p(e.getFullYear())}, ${e.toLocaleTimeString(`en-US`,{hour:`numeric`,minute:`2-digit`})}`},[n?.createdAt]),U=(0,l.useMemo)(()=>n&&Array.isArray(n.items)&&n.items.length>0?n.items:[{id:D||`item-1`,name:w||`প্রোডাক্ট অর্ডার`,title:w||`প্রোডাক্ট অর্ডার`,price:E,qty:1,color:n?.color||``,image:T}],[n,D,w,E,T]),W=n?.subtotal==null?U.reduce((e,t)=>e+(Number(t.price)||0)*(Number(t.qty)||1),0):Number(n.subtotal),G=Number(n?.discount||0),K=n?.shippingCost==null?n?.total==null?V?80:130:Math.max(0,Number(n.total)-W+G):Number(n.shippingCost),q=n?.total==null?Math.max(0,W+K-G):Number(n.total),J=n?.codDue==null?q:Number(n.codDue),Y=Math.max(0,q-J),X=(0,l.useMemo)(()=>ie(n?.note),[n?.note]);(0,l.useEffect)(()=>{let e=n?.id||k;if(!e||A.current)return;let t=`ty_purchase_fired_${e}`;try{if(sessionStorage.getItem(t)===`1`){A.current=!0;return}sessionStorage.setItem(t,`1`)}catch{}A.current=!0;let r=U.map((e,t)=>({id:String(e.id||D||`item_${t+1}`),name:String(e.name||e.title||w||`Product`),price:Number(e.price)||E,qty:Number(e.qty)||1}));te(e,q,r,`landing_${D}`,{name:n?.name,phone:n?.phone,address:n?.address,city:n?.district||(V?`Dhaka`:`Outside Dhaka`)})},[n,k,q,U,D,w,E,V]),(0,l.useEffect)(()=>{let e=n?.id||k;if(!e||!M.awId||j.current)return;let t=`ty_gads_fired_${e}_${M.awId}`;try{if(sessionStorage.getItem(t)===`1`){j.current=!0;return}sessionStorage.setItem(t,`1`)}catch{}j.current=!0,ee({awId:M.awId,label:M.label,value:q,currency:`BDT`,transactionId:e})},[n,k,M,q]);let Z=le.replace(/[^0-9]/g,``),be=Z?Z.startsWith(`88`)?Z:`88${Z}`:`8801633617136`,Q=y||`01633617136`,xe=(y||`01633617136`).replace(/[^0-9+]/g,``),Se=`https://wa.me/${be}?text=${encodeURIComponent(`আসসালামু আলাইকুম, আমার অর্ডার নম্বর #${z} (${m(q)})।`)}`,$=String(n?.name||``).trim();return(0,u.jsxs)(`div`,{translate:`no`,className:`lty-page notranslate`,children:[(0,u.jsx)(`style`,{children:`
        .lty-page {
          --lty-bg: #faf6f0;
          --lty-card: #ffffff;
          --lty-ink: #1e1316;
          --lty-muted: #5d4b50;
          --lty-faint: #8c787d;
          --lty-border: rgba(180, 134, 62, 0.22);
          --lty-border-strong: rgba(180, 134, 62, 0.42);
          --lty-velvet: #1b0d12;
          --lty-wine: #7a1632;
          --lty-wine-deep: #4e0c1f;
          --lty-gold: #b8883b;
          --lty-gold-light: #edd294;
          --lty-gold-soft: #fcf6ea;
          --lty-green: #146c43;
          --lty-green-bg: #eaf6ef;
          min-height: 100vh;
          background:
            radial-gradient(circle at 8% 0%, rgba(184, 136, 59, 0.08), transparent 40%),
            radial-gradient(circle at 94% 6%, rgba(122, 22, 50, 0.06), transparent 36%),
            var(--lty-bg);
          color: var(--lty-ink);
          font-family: 'Montserrat', 'Hind Siliguri', system-ui, -apple-system, sans-serif;
          -webkit-font-smoothing: antialiased;
          line-height: 1.6;
          box-sizing: border-box;
        }
        .lty-page *, .lty-page *::before, .lty-page *::after {
          box-sizing: border-box;
        }

        /* Velvet Obsidian & Champagne Gold Header */
        .lty-header {
          background: linear-gradient(135deg, #14090d 0%, #261017 55%, #14090d 100%);
          border-bottom: 1.5px solid rgba(212, 175, 55, 0.35);
          box-shadow: 0 8px 28px rgba(20, 9, 13, 0.16);
        }
        .lty-header-inner {
          max-width: 1100px;
          margin: 0 auto;
          padding: 15px 24px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
        }
        .lty-brand-link {
          display: inline-flex;
          align-items: center;
          gap: 10px;
          text-decoration: none;
          color: #ffffff;
        }
        .lty-brand-logo {
          height: 38px;
          width: auto;
          max-width: 185px;
          object-fit: contain;
          display: block;
          filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.3));
        }
        .lty-brand-text {
          font-family: 'Cormorant Garamond', Georgia, serif;
          font-size: 23px;
          font-weight: 700;
          letter-spacing: 3.2px;
          color: var(--lty-gold-light);
        }
        .lty-header-right {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .lty-verified-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 5px 12px;
          border-radius: 999px;
          background: rgba(237, 210, 148, 0.1);
          border: 1px solid rgba(237, 210, 148, 0.28);
          color: var(--lty-gold-light);
          font-size: 12px;
          font-weight: 600;
          letter-spacing: 0.3px;
        }
        .lty-print-btn {
          background: linear-gradient(135deg, rgba(255, 255, 255, 0.12), rgba(255, 255, 255, 0.05));
          border: 1px solid rgba(237, 210, 148, 0.4);
          color: #fdf6e9;
          border-radius: 10px;
          padding: 8px 15px;
          font-family: inherit;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 7px;
          transition: all 0.2s ease;
        }
        .lty-print-btn:hover {
          background: rgba(237, 210, 148, 0.18);
          border-color: var(--lty-gold-light);
          transform: translateY(-1px);
        }

        /* Main 2-Column Editorial Grid */
        .lty-main {
          max-width: 1100px;
          margin: 0 auto;
          padding: 30px 24px 64px;
          display: grid;
          grid-template-columns: 1.22fr 0.78fr;
          gap: 26px;
          align-items: start;
        }

        /* Luxury Card Elevation */
        .lty-hero-card, .lty-card {
          background: var(--lty-card);
          border: 1px solid var(--lty-border);
          border-radius: 20px;
          box-shadow:
            0 18px 44px rgba(42, 18, 24, 0.055),
            0 2px 8px rgba(42, 18, 24, 0.025),
            inset 0 1px 0 rgba(255, 255, 255, 0.9);
          margin-bottom: 20px;
          position: relative;
          overflow: hidden;
        }
        .lty-hero-card {
          padding: 28px 28px 24px;
          background: linear-gradient(180deg, #ffffff 0%, #fffcf8 100%);
        }
        .lty-hero-card::before {
          content: "";
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 3.5px;
          background: linear-gradient(90deg, var(--lty-wine) 0%, var(--lty-gold) 55%, var(--lty-green) 100%);
        }
        .lty-confirm-top {
          display: flex;
          align-items: flex-start;
          gap: 18px;
        }
        .lty-seal-outer {
          width: 56px;
          height: 56px;
          border-radius: 50%;
          padding: 4px;
          background: linear-gradient(135deg, rgba(20, 108, 67, 0.16), rgba(184, 136, 59, 0.22));
          border: 1px solid rgba(184, 136, 59, 0.35);
          flex-shrink: 0;
          display: grid;
          place-items: center;
          box-shadow: 0 8px 20px rgba(20, 108, 67, 0.14);
        }
        .lty-seal-inner {
          width: 100%;
          height: 100%;
          border-radius: 50%;
          background: linear-gradient(135deg, #167a4b, #0f5634);
          color: #ffffff;
          display: grid;
          place-items: center;
        }
        .lty-kicker {
          font-family: 'Cormorant Garamond', Georgia, serif;
          font-size: 13.5px;
          font-weight: 700;
          letter-spacing: 2.8px;
          text-transform: uppercase;
          color: #9c6f24;
          display: block;
          margin-bottom: 4px;
        }
        .lty-order-line {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 8px;
          font-size: 13px;
          color: var(--lty-muted);
          margin-bottom: 6px;
        }
        .lty-order-code {
          font-family: 'Montserrat', ui-monospace, monospace;
          font-weight: 700;
          color: var(--lty-wine-deep);
          background: var(--lty-gold-soft);
          border: 1px solid rgba(184, 136, 59, 0.35);
          padding: 2px 10px;
          border-radius: 7px;
          font-size: 12.5px;
          letter-spacing: 0.7px;
        }
        .lty-copy-btn {
          background: #ffffff;
          border: 1px solid var(--lty-border-strong);
          color: var(--lty-ink);
          border-radius: 7px;
          padding: 3px 10px;
          font-family: inherit;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          transition: all 0.15s;
        }
        .lty-copy-btn:hover {
          border-color: var(--lty-wine);
          color: var(--lty-wine);
          background: #fff9f2;
        }
        .lty-title {
          font-size: clamp(22px, 2.9vw, 28px);
          font-weight: 700;
          color: var(--lty-ink);
          margin: 0 0 6px;
          line-height: 1.28;
          letter-spacing: -0.015em;
        }
        .lty-lead {
          font-size: 14.5px;
          color: var(--lty-muted);
          margin: 0;
        }

        /* Luxury Connected Stepper with Fine Icons */
        .lty-track {
          margin-top: 24px;
          padding-top: 22px;
          border-top: 1px solid var(--lty-border);
        }
        .lty-track-bar {
          position: relative;
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 8px;
        }
        .lty-track-line {
          position: absolute;
          top: 16px;
          left: 12.5%;
          right: 12.5%;
          height: 2px;
          background: #ebe3d6;
          z-index: 0;
        }
        .lty-track-fill {
          width: 34%;
          height: 100%;
          background: linear-gradient(90deg, var(--lty-green), var(--lty-gold));
        }
        .lty-tstep {
          position: relative;
          z-index: 1;
          text-align: center;
        }
        .lty-tdot {
          width: 34px;
          height: 34px;
          margin: 0 auto 8px;
          border-radius: 50%;
          background: #ffffff;
          border: 1.5px solid #ddd2c0;
          display: grid;
          place-items: center;
          color: var(--lty-faint);
          box-shadow: 0 4px 10px rgba(0, 0, 0, 0.04);
        }
        .lty-tstep.done .lty-tdot {
          background: linear-gradient(135deg, #167a4b, #0f5634);
          border-color: #0f5634;
          color: #ffffff;
          box-shadow: 0 6px 14px rgba(20, 108, 67, 0.22);
        }
        .lty-tstep.current .lty-tdot {
          border-color: var(--lty-gold);
          background: linear-gradient(135deg, #fffdf8, #f9ebd2);
          color: var(--lty-wine);
          box-shadow: 0 0 0 5px rgba(184, 136, 59, 0.16);
        }
        .lty-tlabel {
          font-size: 13px;
          font-weight: 700;
          color: var(--lty-ink);
          line-height: 1.25;
        }
        .lty-tstep.pending .lty-tlabel {
          color: var(--lty-faint);
          font-weight: 500;
        }
        .lty-tsub {
          font-size: 11.5px;
          color: var(--lty-muted);
          margin-top: 2px;
        }
        .lty-tstep.pending .lty-tsub { color: var(--lty-faint); }

        /* Details Card */
        .lty-card {
          padding: 24px 28px;
        }
        .lty-card-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding-bottom: 14px;
          margin-bottom: 20px;
          border-bottom: 1px solid var(--lty-border);
        }
        .lty-card-title {
          font-size: 16px;
          font-weight: 700;
          color: var(--lty-wine-deep);
          margin: 0;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .lty-status-badge {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 12px;
          font-weight: 600;
          color: var(--lty-green);
          background: var(--lty-green-bg);
          border: 1px solid rgba(20, 108, 67, 0.2);
          padding: 4px 11px;
          border-radius: 999px;
        }
        .lty-status-badge i {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: var(--lty-green);
          display: block;
        }
        .lty-details-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 20px 26px;
        }
        .lty-detail-item {
          display: flex;
          gap: 13px;
          align-items: flex-start;
        }
        .lty-detail-ico {
          width: 38px;
          height: 38px;
          border-radius: 11px;
          background: linear-gradient(135deg, #fffdf9, #f9efe0);
          border: 1px solid rgba(184, 136, 59, 0.32);
          color: var(--lty-wine);
          display: grid;
          place-items: center;
          flex-shrink: 0;
          margin-top: 1px;
          box-shadow: 0 4px 10px rgba(184, 136, 59, 0.08);
        }
        .lty-detail-item h3 {
          font-size: 12px;
          font-weight: 600;
          color: var(--lty-faint);
          margin: 0 0 3px;
        }
        .lty-detail-item p {
          font-size: 14.5px;
          font-weight: 600;
          color: var(--lty-ink);
          margin: 0;
          line-height: 1.45;
          word-break: break-word;
        }
        .lty-detail-sub {
          font-size: 13px !important;
          font-weight: 500 !important;
          color: var(--lty-muted) !important;
          margin-top: 2px !important;
        }

        /* Luxury Gift Card Note */
        .lty-wish-box {
          margin-top: 20px;
          padding: 16px 20px;
          border-radius: 14px;
          background: linear-gradient(135deg, #1b0d12 0%, #3a1220 100%);
          border: 1px solid rgba(237, 210, 148, 0.45);
          color: #f8f2e8;
          box-shadow: 0 10px 26px rgba(27, 13, 18, 0.16);
        }
        .lty-wish-kicker {
          font-family: 'Cormorant Garamond', Georgia, serif;
          font-size: 11.5px;
          letter-spacing: 2.2px;
          text-transform: uppercase;
          color: var(--lty-gold-light);
          display: block;
          margin-bottom: 4px;
        }
        .lty-wish-text {
          font-size: 14.5px;
          font-style: italic;
          margin: 0;
          color: #ffffff;
        }

        /* 3-Point Luxury Assurance Strip */
        .lty-assurance {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 12px;
          margin-bottom: 22px;
        }
        .lty-assure-item {
          background: linear-gradient(180deg, #ffffff 0%, #fffcf7 100%);
          border: 1px solid var(--lty-border);
          border-radius: 14px;
          padding: 13px 14px;
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 13px;
          font-weight: 600;
          color: var(--lty-ink);
          box-shadow: 0 6px 18px rgba(42, 18, 24, 0.03);
        }
        .lty-assure-ico {
          width: 30px;
          height: 30px;
          border-radius: 9px;
          background: var(--lty-gold-soft);
          border: 1px solid rgba(184, 136, 59, 0.28);
          color: var(--lty-gold);
          display: grid;
          place-items: center;
          flex-shrink: 0;
        }

        /* Bottom Support & Return Bar */
        .lty-bottom-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 10px;
        }
        .lty-help-group {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 7px;
          font-size: 12.5px;
          color: var(--lty-muted);
          font-weight: 500;
        }
        .lty-help-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 7px 11px;
          border-radius: 9px;
          font-size: 12.5px;
          font-weight: 600;
          text-decoration: none;
          background: #ffffff;
          border: 1px solid var(--lty-border-strong);
          color: var(--lty-ink);
          transition: all 0.18s ease;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.03);
        }
        .lty-help-btn:hover {
          border-color: var(--lty-wine);
          color: var(--lty-wine);
          transform: translateY(-1px);
        }
        .lty-help-btn.wa {
          background: linear-gradient(135deg, #167a4b, #115e39);
          border-color: #115e39;
          color: #ffffff;
          box-shadow: 0 6px 16px rgba(20, 108, 67, 0.22);
        }
        .lty-help-btn.wa:hover {
          color: #ffffff;
          filter: brightness(1.06);
        }
        .lty-continue-btn {
          background: linear-gradient(135deg, #1b0d12 0%, #3a1220 100%);
          color: var(--lty-gold-light);
          border: 1px solid rgba(212, 175, 55, 0.45);
          border-radius: 10px;
          padding: 9px 17px;
          font-family: inherit;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          box-shadow: 0 8px 22px rgba(27, 13, 18, 0.18);
          transition: all 0.2s ease;
        }
        .lty-continue-btn:hover {
          transform: translateY(-1px);
          box-shadow: 0 12px 26px rgba(122, 22, 50, 0.26);
        }

        /* Right Column: Boutique Invoice Card */
        .lty-invoice {
          background: var(--lty-card);
          border: 1px solid var(--lty-border-strong);
          border-radius: 20px;
          overflow: hidden;
          box-shadow:
            0 20px 48px rgba(42, 18, 24, 0.075),
            0 3px 10px rgba(42, 18, 24, 0.03);
          position: sticky;
          top: 24px;
        }
        .lty-invoice-top {
          padding: 18px 24px;
          background: linear-gradient(180deg, #fffdf9 0%, #faf2e6 100%);
          border-bottom: 1px solid var(--lty-border);
          display: flex;
          justify-content: space-between;
          align-items: baseline;
        }
        .lty-invoice-top h2 {
          font-size: 16.5px;
          font-weight: 700;
          margin: 0;
          color: var(--lty-wine-deep);
        }
        .lty-invoice-date {
          font-size: 12px;
          font-weight: 500;
          color: var(--lty-muted);
        }
        .lty-invoice-body {
          padding: 20px 24px 24px;
        }

        .lty-prod-row {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 4px 0 16px;
        }
        .lty-thumb-wrap {
          position: relative;
          width: 72px;
          height: 72px;
          flex-shrink: 0;
        }
        .lty-thumb {
          width: 72px;
          height: 72px;
          border-radius: 13px;
          border: 1.5px solid rgba(184, 136, 59, 0.35);
          background: var(--lty-bg);
          overflow: hidden;
          display: grid;
          place-items: center;
          box-shadow: 0 6px 14px rgba(0, 0, 0, 0.06);
        }
        .lty-thumb img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .lty-qty-pill {
          position: absolute;
          top: -7px;
          right: -7px;
          min-width: 23px;
          height: 23px;
          padding: 0 6px;
          border-radius: 999px;
          background: linear-gradient(135deg, var(--lty-wine), var(--lty-wine-deep));
          border: 1.5px solid #ffffff;
          color: var(--lty-gold-light);
          font-size: 11.5px;
          font-weight: 700;
          display: grid;
          place-items: center;
          box-shadow: 0 3px 8px rgba(122, 22, 50, 0.25);
        }
        .lty-prod-info { flex: 1; min-width: 0; }
        .lty-prod-name {
          font-size: 14.5px;
          font-weight: 600;
          color: var(--lty-ink);
          margin: 0 0 5px;
          line-height: 1.38;
        }
        .lty-variant-tag {
          display: inline-block;
          font-family: 'Montserrat', 'Hind Siliguri', sans-serif;
          font-size: 11px;
          font-weight: 600;
          letter-spacing: 0.45px;
          color: var(--lty-wine);
          background: rgba(122, 22, 50, 0.07);
          border: 1px solid rgba(122, 22, 50, 0.14);
          padding: 2px 10px;
          border-radius: 999px;
        }
        .lty-prod-price {
          font-size: 15.5px;
          font-weight: 700;
          color: var(--lty-ink);
          font-variant-numeric: tabular-nums;
          flex-shrink: 0;
        }

        .lty-calc {
          padding: 15px 0;
          border-top: 1px dashed var(--lty-border-strong);
          border-bottom: 1px solid var(--lty-border);
          display: flex;
          flex-direction: column;
          gap: 9px;
        }
        .lty-calc-row {
          display: flex;
          justify-content: space-between;
          font-size: 14px;
          color: var(--lty-muted);
          font-variant-numeric: tabular-nums;
        }
        .lty-calc-row span:last-child {
          color: var(--lty-ink);
          font-weight: 600;
        }
        .lty-calc-row.green span:last-child {
          color: var(--lty-green);
        }

        .lty-total-row {
          padding-top: 15px;
          display: flex;
          justify-content: space-between;
          align-items: baseline;
          font-variant-numeric: tabular-nums;
        }
        .lty-total-label {
          font-size: 15.5px;
          font-weight: 700;
          color: var(--lty-ink);
        }
        .lty-total-amount {
          font-size: 25px;
          font-weight: 700;
          color: var(--lty-wine);
        }

        .lty-cod-callout {
          margin-top: 16px;
          padding: 13px 16px;
          border-radius: 12px;
          background: linear-gradient(135deg, #1b0d12 0%, #34111d 100%);
          border: 1px solid rgba(237, 210, 148, 0.4);
          color: #f6efe2;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          font-size: 13px;
        }
        .lty-cod-callout span {
          display: inline-flex;
          align-items: center;
          gap: 7px;
        }
        .lty-cod-callout strong {
          color: var(--lty-gold-light);
          font-size: 17px;
          font-weight: 700;
        }

        @media (max-width: 860px) {
          .lty-main {
            grid-template-columns: 1fr;
            gap: 20px;
            padding: 20px 16px 48px;
          }
          .lty-invoice { position: static; }
        }
        @media (max-width: 600px) {
          .lty-header-inner { padding: 12px 16px; }
          .lty-verified-pill { display: none; }
          .lty-hero-card, .lty-card { padding: 20px 16px; border-radius: 16px; }
          .lty-invoice-top, .lty-invoice-body { padding-left: 16px; padding-right: 16px; }
          .lty-details-grid, .lty-assurance { grid-template-columns: 1fr; gap: 12px; }
          .lty-tlabel { font-size: 11.5px; }
          .lty-tsub { display: none; }
          .lty-bottom-bar { flex-direction: column; align-items: stretch; }
          .lty-continue-btn { justify-content: center; width: 100%; }
        }
        @media print {
          .lty-print-btn, .lty-bottom-bar, .lty-copy-btn { display: none !important; }
          .lty-page { background: #ffffff !important; }
          .lty-header { background: #ffffff !important; border-bottom: 1px solid #ddd !important; }
          .lty-main { grid-template-columns: 1fr 0.85fr !important; padding: 16px 0 !important; }
        }
      `}),(0,u.jsx)(`header`,{className:`lty-header`,children:(0,u.jsxs)(`div`,{className:`lty-header-inner`,children:[(0,u.jsx)(`a`,{href:D?`/page/${D}`:`/`,onClick:e=>{e.preventDefault(),s(D?`page/${D}`:``)},className:`lty-brand-link`,children:C&&!se?(0,u.jsx)(`img`,{src:C,alt:x,className:`lty-brand-logo`,onError:()=>ce(!0)}):(0,u.jsx)(`span`,{className:`lty-brand-text`,children:x})}),(0,u.jsxs)(`div`,{className:`lty-header-right`,children:[(0,u.jsxs)(`span`,{className:`lty-verified-pill`,children:[(0,u.jsxs)(`svg`,{width:`13`,height:`13`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`2.2`,children:[(0,u.jsx)(`path`,{d:`M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z`}),(0,u.jsx)(`path`,{d:`m9 12 2 2 4-4`})]}),(0,u.jsx)(`span`,{children:`অফিশিয়াল অর্ডার রিসিট`})]}),(0,u.jsxs)(`button`,{type:`button`,className:`lty-print-btn`,onClick:()=>window.print(),children:[(0,u.jsxs)(`svg`,{width:`15`,height:`15`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`1.8`,strokeLinecap:`round`,strokeLinejoin:`round`,children:[(0,u.jsx)(`polyline`,{points:`6 9 6 2 18 2 18 9`}),(0,u.jsx)(`path`,{d:`M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2`}),(0,u.jsx)(`rect`,{x:`6`,y:`14`,width:`12`,height:`8`})]}),(0,u.jsx)(`span`,{children:`ইনভয়েস প্রিন্ট`})]})]})]})}),(0,u.jsxs)(`main`,{className:`lty-main`,children:[(0,u.jsxs)(`div`,{children:[(0,u.jsxs)(`div`,{className:`lty-hero-card`,children:[(0,u.jsxs)(`div`,{className:`lty-confirm-top`,children:[(0,u.jsx)(`div`,{className:`lty-seal-outer`,"aria-hidden":`true`,children:(0,u.jsx)(`div`,{className:`lty-seal-inner`,children:(0,u.jsx)(`svg`,{width:`24`,height:`24`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`2.6`,strokeLinecap:`round`,strokeLinejoin:`round`,children:(0,u.jsx)(`polyline`,{points:`20 6 9 17 4 12`})})})}),(0,u.jsxs)(`div`,{style:{flex:1,minWidth:0},children:[(0,u.jsx)(`span`,{className:`lty-kicker`,children:`Order Confirmation`}),(0,u.jsxs)(`div`,{className:`lty-order-line`,children:[(0,u.jsx)(`span`,{children:`অর্ডার আইডি:`}),(0,u.jsxs)(`span`,{className:`lty-order-code`,children:[`#`,z]}),(0,u.jsxs)(`button`,{type:`button`,className:`lty-copy-btn`,onClick:ve,children:[(0,u.jsxs)(`svg`,{width:`12`,height:`12`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`2`,strokeLinecap:`round`,strokeLinejoin:`round`,children:[(0,u.jsx)(`rect`,{x:`9`,y:`9`,width:`13`,height:`13`,rx:`2`}),(0,u.jsx)(`path`,{d:`M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1`})]}),(0,u.jsx)(`span`,{children:oe?`কপি হয়েছে`:`কপি`})]})]}),(0,u.jsxs)(`h1`,{className:`lty-title`,children:[`ধন্যবাদ`,$?`, ${$}`:``,`! আপনার অর্ডারটি কনফার্ম হয়েছে`]}),(0,u.jsxs)(`p`,{className:`lty-lead`,children:[`আমরা আপনার পার্সেলটি যত্নসহকারে প্যাকিংয়ের জন্য প্রস্তুত করছি। সম্ভাব্য ডেলিভারি: `,(0,u.jsx)(`strong`,{style:{color:`var(--lty-wine-deep)`},children:H}),`।`]})]})]}),(0,u.jsx)(`div`,{className:`lty-track`,children:(0,u.jsxs)(`div`,{className:`lty-track-bar`,children:[(0,u.jsx)(`div`,{className:`lty-track-line`,children:(0,u.jsx)(`div`,{className:`lty-track-fill`})}),(0,u.jsxs)(`div`,{className:`lty-tstep done`,children:[(0,u.jsx)(`div`,{className:`lty-tdot`,children:(0,u.jsx)(`svg`,{width:`15`,height:`15`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`2.8`,strokeLinecap:`round`,strokeLinejoin:`round`,children:(0,u.jsx)(`polyline`,{points:`20 6 9 17 4 12`})})}),(0,u.jsx)(`div`,{className:`lty-tlabel`,children:`অর্ডার গৃহীত`}),(0,u.jsx)(`div`,{className:`lty-tsub`,children:`সম্পন্ন হয়েছে`})]}),(0,u.jsxs)(`div`,{className:`lty-tstep current`,children:[(0,u.jsx)(`div`,{className:`lty-tdot`,children:(0,u.jsxs)(`svg`,{width:`15`,height:`15`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`2`,strokeLinecap:`round`,strokeLinejoin:`round`,children:[(0,u.jsx)(`path`,{d:`M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z`}),(0,u.jsx)(`polyline`,{points:`3.27 6.96 12 12.01 20.73 6.96`}),(0,u.jsx)(`line`,{x1:`12`,y1:`22.08`,x2:`12`,y2:`12`})]})}),(0,u.jsx)(`div`,{className:`lty-tlabel`,children:`প্যাকিং ও চেকিং`}),(0,u.jsx)(`div`,{className:`lty-tsub`,children:`প্রস্তুত হচ্ছে`})]}),(0,u.jsxs)(`div`,{className:`lty-tstep pending`,children:[(0,u.jsx)(`div`,{className:`lty-tdot`,children:(0,u.jsxs)(`svg`,{width:`15`,height:`15`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`1.9`,strokeLinecap:`round`,strokeLinejoin:`round`,children:[(0,u.jsx)(`rect`,{x:`1`,y:`3`,width:`15`,height:`13`}),(0,u.jsx)(`polygon`,{points:`16 8 20 8 23 11 23 16 16 16 16 8`}),(0,u.jsx)(`circle`,{cx:`5.5`,cy:`18.5`,r:`2.5`}),(0,u.jsx)(`circle`,{cx:`18.5`,cy:`18.5`,r:`2.5`})]})}),(0,u.jsx)(`div`,{className:`lty-tlabel`,children:`কুরিয়ারে প্রেরণ`}),(0,u.jsx)(`div`,{className:`lty-tsub`,children:`অপেক্ষমাণ`})]}),(0,u.jsxs)(`div`,{className:`lty-tstep pending`,children:[(0,u.jsx)(`div`,{className:`lty-tdot`,children:(0,u.jsxs)(`svg`,{width:`15`,height:`15`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`1.9`,strokeLinecap:`round`,strokeLinejoin:`round`,children:[(0,u.jsx)(`path`,{d:`m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z`}),(0,u.jsx)(`polyline`,{points:`9 22 9 12 15 12 15 22`})]})}),(0,u.jsx)(`div`,{className:`lty-tlabel`,children:`হোম ডেলিভারি`}),(0,u.jsx)(`div`,{className:`lty-tsub`,children:V?`২৪ ঘণ্টায়`:`২–৩ দিনে`})]})]})})]}),(0,u.jsxs)(`div`,{className:`lty-card`,children:[(0,u.jsxs)(`div`,{className:`lty-card-head`,children:[(0,u.jsxs)(`h2`,{className:`lty-card-title`,children:[(0,u.jsxs)(`svg`,{width:`18`,height:`18`,viewBox:`0 0 24 24`,fill:`none`,stroke:`var(--lty-gold)`,strokeWidth:`2`,strokeLinecap:`round`,strokeLinejoin:`round`,children:[(0,u.jsx)(`path`,{d:`M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z`}),(0,u.jsx)(`polyline`,{points:`14 2 14 8 20 8`}),(0,u.jsx)(`line`,{x1:`16`,y1:`13`,x2:`8`,y2:`13`}),(0,u.jsx)(`line`,{x1:`16`,y1:`17`,x2:`8`,y2:`17`})]}),(0,u.jsx)(`span`,{children:`গ্রাহক ও ডেলিভারির বিবরণ`})]}),(0,u.jsxs)(`span`,{className:`lty-status-badge`,children:[(0,u.jsx)(`i`,{}),` ভেরিফায়েড অর্ডার`]})]}),(0,u.jsxs)(`div`,{className:`lty-details-grid`,children:[(0,u.jsxs)(`div`,{className:`lty-detail-item`,children:[(0,u.jsx)(`div`,{className:`lty-detail-ico`,"aria-hidden":`true`,children:(0,u.jsxs)(`svg`,{width:`17`,height:`17`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`1.8`,strokeLinecap:`round`,strokeLinejoin:`round`,children:[(0,u.jsx)(`path`,{d:`M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2`}),(0,u.jsx)(`circle`,{cx:`12`,cy:`7`,r:`4`})]})}),(0,u.jsxs)(`div`,{children:[(0,u.jsx)(`h3`,{children:`গ্রাহকের নাম ও নম্বর`}),(0,u.jsx)(`p`,{children:n?.name||`গ্রাহক`}),n?.phone&&(0,u.jsx)(`p`,{className:`lty-detail-sub`,style:{fontFamily:`'Montserrat', ui-monospace, monospace`,letterSpacing:`0.4px`},children:n.phone})]})]}),(0,u.jsxs)(`div`,{className:`lty-detail-item`,children:[(0,u.jsx)(`div`,{className:`lty-detail-ico`,"aria-hidden":`true`,children:(0,u.jsxs)(`svg`,{width:`17`,height:`17`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`1.8`,strokeLinecap:`round`,strokeLinejoin:`round`,children:[(0,u.jsx)(`rect`,{x:`2`,y:`6`,width:`20`,height:`12`,rx:`2`}),(0,u.jsx)(`circle`,{cx:`12`,cy:`12`,r:`2.2`}),(0,u.jsx)(`path`,{d:`M6 12h.01M18 12h.01`})]})}),(0,u.jsxs)(`div`,{children:[(0,u.jsx)(`h3`,{children:`পেমেন্ট পদ্ধতি`}),(0,u.jsx)(`p`,{children:Y>0?`আংশিক অগ্রিম + COD`:`ক্যাশ অন ডেলিভারি (COD)`}),(0,u.jsxs)(`p`,{className:`lty-detail-sub`,children:[`হাতে পেয়ে `,m(J),` পরিশোধযোগ্য`]})]})]}),(0,u.jsxs)(`div`,{className:`lty-detail-item`,children:[(0,u.jsx)(`div`,{className:`lty-detail-ico`,"aria-hidden":`true`,children:(0,u.jsxs)(`svg`,{width:`17`,height:`17`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`1.8`,strokeLinecap:`round`,strokeLinejoin:`round`,children:[(0,u.jsx)(`path`,{d:`M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z`}),(0,u.jsx)(`circle`,{cx:`12`,cy:`10`,r:`3`})]})}),(0,u.jsxs)(`div`,{children:[(0,u.jsx)(`h3`,{children:`ডেলিভারি ঠিকানা`}),(0,u.jsx)(`p`,{children:n?.address||`ঠিকানা গৃহীত হয়েছে`}),(0,u.jsx)(`p`,{className:`lty-detail-sub`,children:n?.district?`${n.district} (${V?`ঢাকার ভেতরে`:`ঢাকার বাইরে`})`:V?`ঢাকার ভেতরে`:`ঢাকার বাইরে`})]})]}),(0,u.jsxs)(`div`,{className:`lty-detail-item`,children:[(0,u.jsx)(`div`,{className:`lty-detail-ico`,"aria-hidden":`true`,children:(0,u.jsxs)(`svg`,{width:`17`,height:`17`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`1.8`,strokeLinecap:`round`,strokeLinejoin:`round`,children:[(0,u.jsx)(`rect`,{x:`1`,y:`3`,width:`15`,height:`13`}),(0,u.jsx)(`polygon`,{points:`16 8 20 8 23 11 23 16 16 16 16 8`}),(0,u.jsx)(`circle`,{cx:`5.5`,cy:`18.5`,r:`2.5`}),(0,u.jsx)(`circle`,{cx:`18.5`,cy:`18.5`,r:`2.5`})]})}),(0,u.jsxs)(`div`,{children:[(0,u.jsx)(`h3`,{children:`ডেলিভারি ও সময়`}),(0,u.jsx)(`p`,{children:H}),(0,u.jsxs)(`p`,{className:`lty-detail-sub`,children:[`হোম ডেলিভারি (`,K===0?`সম্পূর্ণ ফ্রি`:m(K),`)`]})]})]})]}),X&&(0,u.jsxs)(`div`,{className:`lty-wish-box`,children:[(0,u.jsxs)(`span`,{className:`lty-wish-kicker`,children:[x,` · Complimentary Gift Wish Card`]}),(0,u.jsxs)(`p`,{className:`lty-wish-text`,children:[`“`,X,`”`]})]})]}),(N.length>0||L)&&(0,u.jsxs)(`div`,{style:{marginTop:18,background:`linear-gradient(135deg, #fffdf9, #fdf5e7)`,border:`1.5px solid rgba(184,136,59,0.45)`,borderRadius:16,padding:`18px 20px`,boxShadow:`0 10px 28px rgba(107,18,48,0.06)`},children:[(0,u.jsxs)(`div`,{style:{marginBottom:12},children:[(0,u.jsx)(`span`,{style:{fontSize:11,fontWeight:800,letterSpacing:`0.12em`,textTransform:`uppercase`,color:`#8b5e1a`},children:`EXCLUSIVE SAME-PARCEL OFFER`}),(0,u.jsx)(`h3`,{style:{margin:`3px 0 0`,fontSize:16.5,fontWeight:700,color:`#2b121b`},children:`একই পার্সেলে যোগ করুন — কোনো এক্সট্রা ডেলিভারি চার্জ নেই!`})]}),L&&(0,u.jsx)(`div`,{style:{padding:`10px 14px`,borderRadius:10,background:`#ecfdf5`,border:`1px solid #a7f3d0`,color:`#065f46`,fontSize:13.5,fontWeight:700,marginBottom:N.length>0?12:0},children:L}),(0,u.jsx)(`div`,{style:{display:`flex`,flexDirection:`column`,gap:10},children:N.map(e=>(0,u.jsxs)(`div`,{style:{display:`flex`,alignItems:`center`,justifyContent:`space-between`,gap:12,padding:`12px 14px`,borderRadius:12,background:`#ffffff`,border:`1px solid #eadcc6`,flexWrap:`wrap`},children:[(0,u.jsxs)(`div`,{style:{display:`flex`,alignItems:`center`,gap:12,minWidth:0,flex:1},children:[e.image&&(0,u.jsx)(`img`,{src:e.image,alt:e.title,style:{width:52,height:52,borderRadius:10,objectFit:`cover`,flexShrink:0}}),(0,u.jsxs)(`div`,{style:{minWidth:0},children:[(0,u.jsx)(`div`,{style:{fontSize:11,fontWeight:700,color:`#0f766e`},children:e.badge}),(0,u.jsx)(`div`,{style:{fontSize:14.5,fontWeight:700,color:`#1f161b`},children:e.title}),(0,u.jsxs)(`div`,{style:{fontSize:13.5,marginTop:2},children:[(0,u.jsx)(`strong`,{style:{color:`#6b1230`},children:m(e.specialPrice)}),` `,(0,u.jsx)(`span`,{style:{textDecoration:`line-through`,color:`#9ca3af`,fontSize:12},children:m(e.originalPrice)})]})]})]}),(0,u.jsx)(`button`,{type:`button`,disabled:F===e.offerId,onClick:()=>_e(e),style:{padding:`9px 16px`,borderRadius:10,background:`linear-gradient(135deg, #6b1230, #4a0a20)`,color:`#fff`,border:`none`,fontWeight:700,fontSize:13,cursor:`pointer`,whiteSpace:`nowrap`},children:F===e.offerId?`যোগ হচ্ছে...`:`+ ১ ক্লিকে যোগ করুন`})]},e.offerId))})]}),(0,u.jsxs)(`div`,{className:`lty-assurance`,children:[(0,u.jsxs)(`div`,{className:`lty-assure-item`,children:[(0,u.jsx)(`div`,{className:`lty-assure-ico`,children:(0,u.jsxs)(`svg`,{width:`16`,height:`16`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`2`,children:[(0,u.jsx)(`path`,{d:`M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z`}),(0,u.jsx)(`path`,{d:`m9 12 2 2 4-4`})]})}),(0,u.jsx)(`span`,{children:`১০০% অরিজিনাল পণ্য`})]}),(0,u.jsxs)(`div`,{className:`lty-assure-item`,children:[(0,u.jsx)(`div`,{className:`lty-assure-ico`,children:(0,u.jsxs)(`svg`,{width:`16`,height:`16`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`2`,children:[(0,u.jsx)(`polyline`,{points:`20 12 20 22 4 22 4 12`}),(0,u.jsx)(`rect`,{x:`2`,y:`7`,width:`20`,height:`5`}),(0,u.jsx)(`line`,{x1:`12`,y1:`22`,x2:`12`,y2:`7`}),(0,u.jsx)(`path`,{d:`M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z`}),(0,u.jsx)(`path`,{d:`M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z`})]})}),(0,u.jsx)(`span`,{children:`সুরক্ষিত গিফট প্যাকিং`})]}),(0,u.jsxs)(`div`,{className:`lty-assure-item`,children:[(0,u.jsx)(`div`,{className:`lty-assure-ico`,children:(0,u.jsxs)(`svg`,{width:`16`,height:`16`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`2`,children:[(0,u.jsx)(`circle`,{cx:`12`,cy:`12`,r:`10`}),(0,u.jsx)(`path`,{d:`M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8`}),(0,u.jsx)(`path`,{d:`M12 18V6`})]})}),(0,u.jsx)(`span`,{children:`হাতে পেয়ে মূল্য পরিশোধ`})]})]}),(0,u.jsxs)(`div`,{className:`lty-bottom-bar`,children:[(0,u.jsxs)(`div`,{className:`lty-help-group`,children:[(0,u.jsx)(`span`,{children:`পরিবর্তন বা সহায়তায়:`}),(0,u.jsxs)(`a`,{href:Se,target:`_blank`,rel:`noopener noreferrer`,className:`lty-help-btn wa`,children:[(0,u.jsx)(`svg`,{width:`15`,height:`15`,viewBox:`0 0 24 24`,fill:`currentColor`,children:(0,u.jsx)(`path`,{d:`M20.52 3.48A11.82 11.82 0 0 0 12.04 0C5.5 0 .18 5.32.18 11.86c0 2.09.55 4.13 1.59 5.93L0 24l6.38-1.67a11.84 11.84 0 0 0 5.66 1.44h.01c6.54 0 11.86-5.32 11.86-11.86 0-3.17-1.23-6.15-3.39-8.43ZM12.05 21.77h-.01a9.86 9.86 0 0 1-5.03-1.38l-.36-.21-3.79.99 1.01-3.69-.24-.38a9.85 9.85 0 0 1-1.51-5.24c0-5.46 4.44-9.9 9.91-9.9 2.64 0 5.13 1.03 7 2.9a9.84 9.84 0 0 1 2.9 7c0 5.46-4.44 9.91-9.88 9.91Zm5.43-7.42c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.25-.46-2.39-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35Z`})}),(0,u.jsx)(`span`,{children:`WhatsApp`})]}),(0,u.jsxs)(`button`,{type:`button`,className:`lty-help-btn`,style:{background:`#e0f2fe`,borderColor:`#7dd3fc`,color:`#0369a1`},onClick:()=>{let e=Q;try{navigator.clipboard?.writeText(e)}catch{}R(!0),setTimeout(()=>R(!1),3e3)},title:`imo নাম্বার কপি করুন`,children:[(0,u.jsx)(`span`,{style:{display:`inline-grid`,placeItems:`center`,width:16,height:16,borderRadius:`50%`,background:`#0284c7`,color:`#fff`,fontSize:8.5,fontWeight:800},children:`imo`}),(0,u.jsx)(`span`,{children:ge?`কপি হয়েছে: ${Q}`:`imo`})]}),(0,u.jsxs)(`a`,{href:`tel:${xe}`,"data-direct-tel":`1`,className:`lty-help-btn`,children:[(0,u.jsx)(`svg`,{width:`14`,height:`14`,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`2`,strokeLinecap:`round`,strokeLinejoin:`round`,children:(0,u.jsx)(`path`,{d:`M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z`})}),(0,u.jsx)(`span`,{children:Q})]})]}),(0,u.jsx)(`button`,{type:`button`,className:`lty-continue-btn`,onClick:()=>{s(D?`page/${D}`:``)},children:(0,u.jsx)(`span`,{children:`← প্রোডাক্ট পেজে ফিরুন`})})]})]}),(0,u.jsxs)(`aside`,{className:`lty-invoice`,"aria-label":`অর্ডার সামারি`,children:[(0,u.jsxs)(`div`,{className:`lty-invoice-top`,children:[(0,u.jsx)(`h2`,{children:`অর্ডার সামারি`}),(0,u.jsx)(`span`,{className:`lty-invoice-date`,children:ye})]}),(0,u.jsx)(`div`,{className:`lty-invoice-body`,children:h?(0,u.jsx)(`div`,{style:{padding:`24px 0`,textAlign:`center`,color:`var(--lty-muted)`,fontSize:13.5},children:`লোড হচ্ছে...`}):(0,u.jsxs)(u.Fragment,{children:[U.map((e,t)=>{let n=e.name||e.title||w||`প্রোডাক্ট`,r=e.image||T||``,i=Number(e.price)||E,a=Math.max(1,Number(e.qty)||1),o=[e.color,e.size].filter(Boolean).join(` · `);return(0,u.jsxs)(`div`,{className:`lty-prod-row`,children:[(0,u.jsxs)(`div`,{className:`lty-thumb-wrap`,children:[(0,u.jsx)(`div`,{className:`lty-thumb`,children:r?(0,u.jsx)(`img`,{src:r,alt:n}):(0,u.jsx)(`span`,{style:{fontWeight:700,color:`var(--lty-wine)`},children:n.charAt(0).toUpperCase()})}),(0,u.jsx)(`span`,{className:`lty-qty-pill`,children:a})]}),(0,u.jsxs)(`div`,{className:`lty-prod-info`,children:[(0,u.jsx)(`p`,{className:`lty-prod-name`,children:n}),o&&(0,u.jsx)(`span`,{className:`lty-variant-tag`,children:o})]}),(0,u.jsx)(`div`,{className:`lty-prod-price`,children:m(i*a)})]},e.id||t)}),(0,u.jsxs)(`div`,{className:`lty-calc`,children:[(0,u.jsxs)(`div`,{className:`lty-calc-row`,children:[(0,u.jsx)(`span`,{children:`সাবটোটাল`}),(0,u.jsx)(`span`,{children:m(W)})]}),G>0&&(0,u.jsxs)(`div`,{className:`lty-calc-row green`,children:[(0,u.jsx)(`span`,{children:`ডিসকাউন্ট`}),(0,u.jsxs)(`span`,{children:[`-`,m(G)]})]}),(0,u.jsxs)(`div`,{className:`lty-calc-row ${K===0?`green`:``}`,children:[(0,u.jsx)(`span`,{children:`ডেলিভারি চার্জ`}),(0,u.jsx)(`span`,{children:K===0?`সম্পূর্ণ ফ্রি`:m(K)})]}),Y>0&&(0,u.jsxs)(`div`,{className:`lty-calc-row green`,children:[(0,u.jsx)(`span`,{children:`অগ্রিম পরিশোধ`}),(0,u.jsxs)(`span`,{children:[`-`,m(Y)]})]})]}),(0,u.jsxs)(`div`,{className:`lty-total-row`,children:[(0,u.jsx)(`span`,{className:`lty-total-label`,children:`সর্বমোট বিল`}),(0,u.jsx)(`span`,{className:`lty-total-amount`,children:m(q)})]}),(0,u.jsxs)(`div`,{className:`lty-cod-callout`,children:[(0,u.jsxs)(`span`,{children:[(0,u.jsxs)(`svg`,{width:`16`,height:`16`,viewBox:`0 0 24 24`,fill:`none`,stroke:`var(--lty-gold-light)`,strokeWidth:`2`,children:[(0,u.jsx)(`path`,{d:`M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z`}),(0,u.jsx)(`path`,{d:`m9 12 2 2 4-4`})]}),(0,u.jsx)(`span`,{children:`হাতে পেয়ে প্রদেয় (COD)`})]}),(0,u.jsx)(`strong`,{children:m(J)})]})]})})]})]})]},`lty-page`)}export{h as LandingThankYou};