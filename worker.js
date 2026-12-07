// LaTasa — Cloudflare Worker (sirve la app en "/" y las tasas en "/api")

const num = (x) => {
  const n = typeof x === "number" ? x : parseFloat(String(x).replace(",", "."));
  return isFinite(n) && n > 0 ? n : null;
};

async function getJson(url, opts) {
  const r = await fetch(url, Object.assign({ signal: AbortSignal.timeout(8000) }, opts || {}));
  if (!r.ok) throw new Error(url + " -> " + r.status);
  return r.json();
}

// BCV (dólar y euro) vía DolarApi Venezuela
async function bcv(path) {
  const j = await getJson("https://ve.dolarapi.com/v1/" + path);
  return { valor: num(j.promedio) || num(j.venta) || num(j.compra), fecha: j.fechaActualizacion || null };
}

// USDT: promedio recortado de los anuncios de Binance P2P (compra de USDT en VES)
async function binanceP2P() {
  const j = await getJson("https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" },
    body: JSON.stringify({
      fiat: "VES", asset: "USDT", tradeType: "BUY", page: 1, rows: 20,
      countries: [], payTypes: [], publisherType: null,
      proMerchantAds: false, shieldMerchantAds: false,
    }),
  });
  const precios = (j.data || []).map((a) => num(a.adv && a.adv.price)).filter(Boolean).sort((a, b) => a - b);
  if (precios.length < 5) throw new Error("pocos anuncios");
  const cut = Math.floor(precios.length * 0.2);
  const mid = precios.slice(cut, precios.length - cut);
  return { valor: mid.reduce((s, x) => s + x, 0) / mid.length, n: precios.length };
}

// Respaldo si Binance no responde: dólar paralelo de DolarApi
async function usdtRespaldo() {
  const j = await getJson("https://ve.dolarapi.com/v1/dolares/paralelo");
  return { valor: num(j.promedio) || num(j.venta) || num(j.compra), n: 0 };
}

async function buildData() {
  const out = { bcv: null, eur: null, usdt: null, fechaBcv: null, fechaEur: null, usdtFuente: null, errores: [], actualizado: new Date().toISOString() };
  const tareas = [
    bcv("dolares/oficial").then((r) => { out.bcv = r.valor; out.fechaBcv = r.fecha; }),
    bcv("euros/oficial").then((r) => { out.eur = r.valor; out.fechaEur = r.fecha; }),
    binanceP2P()
      .then((r) => { out.usdt = r.valor; out.usdtFuente = "Binance P2P (promedio de " + r.n + " anuncios)"; })
      .catch((e) => {
        out.errores.push("binance: " + e.message);
        return usdtRespaldo().then((r) => { out.usdt = r.valor; out.usdtFuente = "Respaldo: dólar paralelo (Binance no respondió)"; });
      }),
  ];
  const res = await Promise.allSettled(tareas);
  res.forEach((r) => { if (r.status === "rejected") out.errores.push(String(r.reason && r.reason.message || r.reason)); });
  return out;
}

async function cachedData(ctx) {
  const key = new Request("https://latasa.internal/data");
  const hit = await caches.default.match(key);
  if (hit) return hit.json();
  const data = await buildData();
  // Solo guardamos en caché si salió todo bien; si no, se reintenta en la próxima visita
  if (data.bcv && data.eur && data.usdt) {
    const resp = new Response(JSON.stringify(data), { headers: { "Cache-Control": "max-age=120" } });
    ctx.waitUntil(caches.default.put(key, resp));
  }
  return data;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api") {
      const data = await cachedData(ctx);
      return new Response(JSON.stringify(data), {
        headers: { "content-type": "application/json;charset=UTF-8", "access-control-allow-origin": "*", "cache-control": "no-store" },
      });
    }
    return new Response(HTML, { headers: { "content-type": "text/html;charset=UTF-8", "cache-control": "no-cache" } });
  },
};

const HTML = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="LaTasa">
<meta name="application-name" content="LaTasa">
<meta name="theme-color" content="#0a7d4f">
<title>LaTasa</title>
<style>
:root{--bg:#f4f5f7;--card:#fff;--tx:#14181f;--mut:#6a7380;--ac:#0a7d4f;--bd:#e1e4e9;--warn:#b45309;--good:#0a7d4f;--bad:#c2271d;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--bg:#101319;--card:#1a1f28;--tx:#eef1f5;--mut:#98a2b0;--ac:#3ddc97;--bd:#2a313d;--warn:#f5b14c;--good:#3ddc97;--bad:#ff6b5f;color-scheme:dark}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--tx);font:16px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}
main{max-width:480px;margin:0 auto;padding:16px}
h1{font-size:20px;margin:4px 0 2px}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}
.sub{color:var(--mut);font-size:13px;margin:0 0 14px}
.card{background:var(--card);border:1px solid var(--bd);border-radius:18px;padding:16px;margin-bottom:12px}
.lbl{font-size:12px;color:var(--mut);text-transform:uppercase;letter-spacing:.05em;margin-bottom:6px}
select,input{font:inherit;color:var(--tx);background:var(--bg);border:1px solid var(--bd);border-radius:12px;padding:12px;min-width:0;width:100%}
.amt{font-size:40px;font-weight:700;padding:10px 14px;font-variant-numeric:tabular-nums}
.seg{display:flex;gap:6px;margin-bottom:12px}
.seg button{flex:1;padding:10px;border-radius:12px;border:1px solid var(--bd);background:var(--bg);color:var(--tx);font:inherit;font-size:14px}
.seg button.on{background:var(--ac);color:#fff;border-color:var(--ac)}
.two{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:14px}
.two select{font-size:15px;font-weight:600}
.mini{font-size:15px;color:var(--mut);margin-top:6px;font-variant-numeric:tabular-nums}
.res{text-align:center;border:2px solid var(--bd)}
.res.good{border-color:var(--good)}.res.bad{border-color:var(--bad)}
.res .big{font-size:34px;font-weight:800;line-height:1.1;margin:6px 0;font-variant-numeric:tabular-nums}
.conv{text-align:center}
.conv .head{font-size:16px;color:var(--mut);font-weight:500}
.conv .big{font-size:48px;font-weight:800;line-height:1.1;margin:6px 0;font-variant-numeric:tabular-nums}
.conv .det{margin-top:8px;color:var(--mut);font-size:14px}
.res.good .big,.res.good .pct{color:var(--good)}
.res.bad .big,.res.bad .pct{color:var(--bad)}
.res .head{font-size:18px;font-weight:600}
.res .pct{font-size:26px;font-weight:700}
.res .det{margin-top:12px;padding-top:10px;border-top:1px solid var(--bd);color:var(--mut);font-size:14px;font-variant-numeric:tabular-nums}
.res .det b{color:var(--tx)}
.line{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--bd);font-variant-numeric:tabular-nums}
.line:last-child{border:0}
.line span:first-child{color:var(--mut)}
.line div{text-align:right}.line b{font-size:18px}
.line small{display:block;color:var(--mut);font-size:12px;font-weight:400}
table{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}
td,th{padding:7px 4px;text-align:right;border-bottom:1px solid var(--bd)}
th:first-child,td:first-child{text-align:left}
th{color:var(--mut);font-weight:500;font-size:12px}
.rf{border:1px solid var(--bd);background:var(--card);color:var(--tx);border-radius:10px;padding:8px 12px;font:inherit;font-size:14px;width:auto}
.warn{color:var(--warn);font-size:13px;margin:0 0 12px}
.foot{font-size:12px;color:var(--mut)}
</style>
</head>
<body>
<main>
<div class="top"><div><h1>LaTasa</h1><p class="sub" id="est">Cargando tasas…</p></div><button class="rf" id="rf">Actualizar</button></div>
<p class="warn" id="aviso" hidden></p>

<div class="card">
<div class="seg"><button id="m1" class="on">US$ → Bs</button><button id="m2">Bs → US$</button></div>
<div class="lbl" id="lblAmt">Monto en dólares (US$)</div>
<input class="amt" id="amt" type="number" inputmode="decimal" placeholder="0" value="10">
<div class="two">
<div><div class="lbl" id="lA">Tasa de pago</div><select id="selA"></select><div class="mini" id="rA">—</div></div>
<div><div class="lbl" id="lB">Comparar con</div><select id="selB"></select><div class="mini" id="rB">—</div></div>
</div>
</div>

<div class="card conv">
<div class="head" id="cLbl">Cargando…</div>
<div class="big" id="cBig">—</div>
<div class="det" id="cDet"></div>
</div>

<div class="card res" id="resCard">
<div class="head" id="rLbl"></div>
<div class="big" id="rBig">—</div>
<div class="pct" id="rPct"></div>
<div class="det" id="rDet"></div>
</div>

<div class="card"><div class="lbl">Tasas de hoy (Bs por unidad)</div><div id="all"></div></div>

<div class="card">
<div class="lbl">Brecha entre todas las tasas</div>
<table id="tbl"></table>
<p class="sub" style="margin:8px 0 0">Cada celda: cuánto más alta es la tasa de la columna frente a la de la fila.</p>
</div>

<p class="foot" id="fuentes"></p>
<p class="foot">Referencias informativas. El BCV publica su tasa una vez por día hábil; el USDT cambia durante el día.</p>
<footer class="foot" style="margin-top:14px">© 2026 serg1nho.</footer>
</main>
<script>
var D=null,S={a:"eur",b:"bcv",mode:1};
var N={bcv:"Dólar BCV",eur:"Euro BCV",usdt:"USDT (P2P)"};
var K=["eur","bcv","usdt"];
try{var q=JSON.parse(localStorage.getItem("latasa_sel")||"null");if(q&&K.indexOf(q.a)>-1&&K.indexOf(q.b)>-1){S.a=q.a;S.b=q.b}}catch(e){}
var $=function(i){return document.getElementById(i)};
function f(n){return n.toLocaleString("es-VE",{minimumFractionDigits:2,maximumFractionDigits:2})}
function sg(n){return(n>=0?"+":"−")+f(Math.abs(n))}
function fill(sel,v){sel.innerHTML="";K.forEach(function(k){var o=document.createElement("option");o.value=k;o.textContent=N[k];if(k==v)o.selected=true;sel.appendChild(o)})}
function ago(iso){var m=Math.round((Date.now()-new Date(iso).getTime())/60000);if(m<1)return "hace un momento";if(m<60)return "hace "+m+" min";var h=Math.round(m/60);return "hace "+h+" h"}
function save(){try{localStorage.setItem("latasa_sel",JSON.stringify({a:S.a,b:S.b}))}catch(e){}}
function labels(){
 $("m1").className=S.mode==1?"on":"";$("m2").className=S.mode==2?"on":"";
 $("lblAmt").textContent=S.mode==1?"Monto en dólares (US$)":"Monto en bolívares (Bs)";
}
function render(){
 labels();
 if(!D)return;
 var A=D[S.a],B=D[S.b];
 $("rA").textContent=f(A)+" Bs";$("rB").textContent=f(B)+" Bs";
 var v=parseFloat($("amt").value),rc=$("resCard"),cls="";
 if(!(v>=0)){rc.className="card res";$("cLbl").textContent="Escribe un monto";$("cBig").textContent="—";$("cDet").textContent="";$("rLbl").textContent="";$("rBig").textContent="";$("rPct").textContent="";$("rDet").innerHTML=""}
 else{
  var pct=(A/B-1)*100,lbl,big,det,cl,cb;
  if(S.mode==1){
   var bA=v*A,bB=v*B,d=bA-bB;
   if(Math.abs(d)<0.005){lbl="Sin diferencia";cls=""}
   else if(d>0){lbl="Pérdida";cls="bad"}else{lbl="Ahorro";cls="good"}
   big=f(Math.abs(d))+" Bs";
   cl=f(v)+" US$ equivalen a";cb=f(bA)+" Bs";det="A "+N[S.b]+" serían <b>"+f(bB)+" Bs</b><br>La diferencia equivale a US$ <b>"+f(Math.abs(d)/B)+"</b> al valor de "+N[S.b];
  }else{
   var uA=v/A,uB=v/B;
   lbl="A "+N[S.b]+" serían";cls="";big="US$ "+f(uB);
   cl=f(v)+" Bs equivalen a";cb="US$ "+f(uA);
   det="Diferencia: US$ <b>"+f(Math.abs(uB-uA))+"</b> ("+f(Math.abs(pct))+" %)";
  }
  if(S.a==S.b){lbl="Sin diferencia";cls="";big="0,00";pct=0}
  rc.className="card res "+cls;
  $("cLbl").textContent=cl;$("cBig").textContent=cb;$("cDet").textContent="a tasa "+N[S.a]+" ("+f(A)+" Bs)";
  $("rLbl").textContent=lbl;$("rBig").textContent=big;
  $("rPct").textContent=S.mode==1?f(Math.abs(pct))+" %":"";
  $("rDet").innerHTML=det;
 }
 var ah="";["bcv","eur","usdt"].forEach(function(k){
  var sub=k=="bcv"?"Tasa oficial de referencia":"+"+f((D[k]/D.bcv-1)*100)+" % sobre el Dólar BCV";
  ah+='<div class="line"><span>'+N[k]+'</span><div><b>'+f(D[k])+' Bs</b><small>'+sub+'</small></div></div>'});
 $("all").innerHTML=ah;
 var t="<tr><th></th>"+K.map(function(k){return"<th>"+N[k]+"</th>"}).join("")+"</tr>";
 K.forEach(function(r){t+="<tr><td>"+N[r]+"</td>"+K.map(function(c){return"<td>"+(r==c?"—":f((D[c]/D[r]-1)*100)+"%")+"</td>"}).join("")+"</tr>"});
 $("tbl").innerHTML=t;
 $("fuentes").textContent="USDT: "+(D.usdtFuente||"sin dato")+". BCV vía DolarApi Venezuela.";
}
function estado(){if(D)$("est").textContent="Actualizado "+ago(D.actualizado)}
function cargar(){
 $("est").textContent="Actualizando…";
 fetch("/api",{cache:"no-store"}).then(function(r){return r.json()}).then(function(j){
  if(!(j.bcv>0&&j.eur>0&&j.usdt>0))throw new Error("datos incompletos");
  D=j;$("aviso").hidden=true;
  try{localStorage.setItem("latasa_last",JSON.stringify(j))}catch(e){}
  estado();render();
 }).catch(function(){
  if(!D){try{D=JSON.parse(localStorage.getItem("latasa_last")||"null")}catch(e){}}
  if(D){$("aviso").hidden=false;$("aviso").textContent="No pude actualizar. Mostrando las últimas tasas guardadas ("+ago(D.actualizado)+").";estado();render()}
  else{$("est").textContent="Sin conexión y sin datos guardados."}
 });
}
fill($("selA"),S.a);fill($("selB"),S.b);
$("selA").onchange=function(){S.a=this.value;save();render()};
$("selB").onchange=function(){S.b=this.value;save();render()};
$("amt").oninput=render;
$("m1").onclick=function(){S.mode=1;render()};
$("m2").onclick=function(){S.mode=2;render()};
$("rf").onclick=cargar;
document.addEventListener("visibilitychange",function(){if(!document.hidden)cargar()});
setInterval(cargar,120000);
setInterval(estado,30000);
labels();cargar();
</script>
</body>
</html>`;
