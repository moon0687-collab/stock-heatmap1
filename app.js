const $=id=>document.getElementById(id);
const KIS_BASE="https://stock-manager-kis.moon0687.workers.dev";
const AUTO_REFRESH_MS=60000;
let quoteBusy=false; let lastQuoteUpdate=null; let quoteTimer=null; let fxTimer=null; let fxBusy=false;
const seed=[{id:1,name:"팔란티어",code:"PLTR",market:"미국",qty:11,avg:152,price:"",change:""},{id:2,name:"JYP Ent.",code:"035900",market:"한국",qty:12,avg:78000,price:"",change:""},{id:3,name:"율촌화학",code:"008730",market:"한국",qty:60,avg:30000,price:"",change:""}];
let data=JSON.parse(localStorage.getItem("msmp-data")||"null")||{stocks:seed,trades:[],fx:1400};
if(!Array.isArray(data.stocks))data.stocks=[];if(!Array.isArray(data.trades))data.trades=[];if(!data.fx)data.fx=1400;
let deferredPrompt=null;
function save(){localStorage.setItem("msmp-data",JSON.stringify(data));render()}
function n(v){return Number(v)||0} function won(v){return n(v).toLocaleString("ko-KR",{maximumFractionDigits:2})+"원"}
function render(){
 $("fx").value=data.fx;
 let kCost=0,uCost=0,profit=0,allPrices=true;
 data.stocks.forEach(s=>{let cost=n(s.qty)*n(s.avg),p=n(s.qty)*(n(s.price)-n(s.avg));if(s.market==="한국"){kCost+=cost;profit+=p}else{uCost+=cost;profit+=p*n(data.fx)}if(!n(s.price))allPrices=false});
 $("krwCost").textContent=won(kCost);$("usdCost").textContent="$"+uCost.toLocaleString("en-US",{maximumFractionDigits:2});
 $("profit").textContent=allPrices?((profit>=0?"+":"")+won(profit)):"현재가 입력 필요";$("profit").style.color=allPrices?(profit>=0?"#ff7777":"#78b5ff"):"#eef3fb";
 $("stocks").innerHTML=data.stocks.map(s=>{let c=n(s.price)>0&&n(s.avg)>0?(n(s.price)/n(s.avg)-1)*100:null;let cls=c===null?"neutral":c>=0?"upbg":"downbg";let pct=s.change===""||s.change===undefined?"--":(n(s.change)>0?"+":"")+n(s.change).toFixed(2)+"%";let px=n(s.price)>0?(s.market==="미국"?"$":"")+n(s.price).toLocaleString(s.market==="미국"?"en-US":"ko-KR",{maximumFractionDigits:4})+(s.market==="한국"?"원":""):"미입력";return `<article class="stock ${cls}"><div><span class="ticker">${esc(s.code)} · ${s.market}</span><h3>${esc(s.name)}</h3><div class="change">${pct}</div><div class="price-line">현재가 ${px}</div><p>${s.qty}주 · 평단 ${s.market==="미국"?"$":""}${n(s.avg).toLocaleString("ko-KR")}</p>${c!==null?`<p>평단 대비 ${c.toFixed(2)}%</p>`:""}</div><div><button data-edit="${s.id}">수정</button> <button data-del="${s.id}">삭제</button></div></article>`}).join("");
 $("trades").innerHTML=data.trades.slice().reverse().map(t=>`<tr><td>${esc(t.date)}</td><td>${esc(t.name)}</td><td>${esc(t.side)}</td><td>${t.qty}</td><td>${t.price}</td><td>${t.fee||0}</td><td><button data-tradedel="${t.id}">삭제</button></td></tr>`).join("")||'<tr><td colspan="7">아직 기록된 거래가 없습니다.</td></tr>';
}
function esc(x){return String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}

function setQuoteStatus(message,kind=""){const el=$("quoteStatus");if(!el)return;el.textContent=message;el.className="quote-status"+(kind?" "+kind:"")}
function quoteValue(obj,keys){for(const k of keys){if(obj&&obj[k]!==undefined&&obj[k]!==null&&obj[k]!=="")return Number(obj[k])}return NaN}
async function fetchQuote(stock){const market=stock.market==="한국"?"KR":"US";const code=String(stock.code||"").trim().toUpperCase();if(!code)throw Error(stock.name+": 종목코드가 없습니다.");const url=new URL(KIS_BASE+"/quote");url.searchParams.set("market",market);url.searchParams.set("code",code);if(market==="US")url.searchParams.set("exchange",stock.exchange||"NAS");const response=await fetch(url.toString(),{method:"GET",cache:"no-store"});let body;try{body=await response.json()}catch{throw Error(stock.name+": 서버 응답을 읽을 수 없습니다.")}if(!response.ok||body.status!=="ok")throw Error(stock.name+": "+(body.message||body.error||("HTTP "+response.status)));const d=body.data||{};const price=market==="KR"?quoteValue(d,["stck_prpr","prpr"]):quoteValue(d,["last","ovrs_nmix_prpr"]);const change=market==="KR"?quoteValue(d,["prdy_ctrt","rate"]):quoteValue(d,["rate"]);if(!Number.isFinite(price)||price<=0)throw Error(stock.name+": 현재가 데이터가 없습니다.");stock.price=String(price);if(Number.isFinite(change))stock.change=String(change);stock.quoteAt=body.receivedAt||new Date().toISOString();return stock}

async function refreshFx(){
  if(fxBusy)return;
  fxBusy=true;
  const status=$("fxStatus");
  if(status){status.textContent="무료 기준환율 확인 중…";status.className="quote-status";}
  try{
    const response=await fetch(KIS_BASE+"/fx",{method:"GET",cache:"no-store"});
    let body;
    try{body=await response.json()}catch{throw Error("환율 서버 응답을 읽을 수 없습니다.");}
    if(!response.ok||body.status!=="ok")throw Error(body.message||body.error||("HTTP "+response.status));
    const rate=Number(body.rates?.KRW ?? body.rate);
    if(!Number.isFinite(rate)||rate<=0)throw Error("환율 데이터가 올바르지 않습니다.");
    data.fx=rate;
    localStorage.setItem("msmp-data",JSON.stringify(data));
    render();
    if(status){
      const date=body.date||"제공일 미표시";
      status.textContent=`USD/KRW ${rate.toLocaleString("ko-KR",{maximumFractionDigits:4})} · 기준일 ${date} · 무료 기준환율`;
      status.className="quote-status ok";
    }
  }catch(error){
    if(status){status.textContent="환율 자동 조회 실패: "+error.message+" · 기존 환율을 유지합니다.";status.className="quote-status error";}
  }finally{fxBusy=false;}
}
function startFxPolling(){
  if(fxTimer)clearInterval(fxTimer);
  refreshFx();
  fxTimer=setInterval(()=>{if(!document.hidden)refreshFx()},5*60*1000);
}

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function isRateLimitError(error){const m=String(error?.message||error||"").toLowerCase();return m.includes("초당")||m.includes("거래건수")||m.includes("too many")||m.includes("rate limit")||m.includes("429")}
async function fetchQuoteWithRetry(stock){try{return await fetchQuote(stock)}catch(error){if(!isRateLimitError(error))throw error;setQuoteStatus(`${stock.name}: API 호출 제한 감지 · 잠시 대기 후 재시도합니다.`);await sleep(3000);return await fetchQuote(stock)}}
async function refreshQuotes(){if(quoteBusy)return;const targets=data.stocks.filter(s=>s.code);if(!targets.length){setQuoteStatus("조회할 종목이 없습니다.");return}quoteBusy=true;const btn=$("refreshQuotes");if(btn){btn.disabled=true;btn.textContent="조회 중…"}setQuoteStatus(`시세 조회 시작 · ${targets.length}개 종목을 순차 조회합니다.`);let ok=0,errors=[];try{for(let i=0;i<targets.length;i++){const stock=targets[i];setQuoteStatus(`${i+1}/${targets.length} · ${stock.name} 조회 중…`);try{await fetchQuoteWithRetry(stock);ok++}catch(error){errors.push(error?.message||stock.name+" 조회 실패")}if(i<targets.length-1)await sleep(1400)}lastQuoteUpdate=new Date();localStorage.setItem("msmp-data",JSON.stringify(data));render();const time=lastQuoteUpdate.toLocaleTimeString("ko-KR");if(errors.length)setQuoteStatus(`${ok}개 종목 조회 성공 · ${errors.length}개 실패: ${errors.join(" / ")} · ${time}`,ok?"":"error");else setQuoteStatus(`${ok}개 종목 시세 갱신 완료 · ${time}`,"ok")}catch(e){setQuoteStatus("시세 조회 오류: "+e.message,"error")}finally{quoteBusy=false;if(btn){btn.disabled=false;btn.textContent="시세 새로고침"}}}
function startQuotePolling(){if(quoteTimer)clearInterval(quoteTimer);quoteTimer=setInterval(()=>{if(!document.hidden)refreshQuotes()},AUTO_REFRESH_MS)}
$("refreshQuotes").addEventListener("click",refreshQuotes);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)refreshQuotes()});

document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>{
document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===b));["portfolio","journal","backup"].forEach(id=>$(id).hidden=id!==b.dataset.tab)});
$("fx").onchange=e=>{data.fx=n(e.target.value)||1400;save();const st=$("fxStatus");if(st){st.textContent="환율을 수동 변경했습니다. 다음 자동 조회 때 무료 기준환율로 갱신됩니다.";st.className="quote-status";}};
$("addStock").onclick=()=>{ $("stockForm").reset();$("stockId").value="";$("stockTitle").textContent="종목 추가";$("stockDialog").showModal()};
$("stocks").onclick=e=>{let id=Number(e.target.dataset.edit);if(id){let s=data.stocks.find(x=>x.id===id);$("stockId").value=id;["market","name","code","qty","avg","price","change"].forEach(k=>$(k).value=s[k]??"");$("stockTitle").textContent="종목 수정";$("stockDialog").showModal()}let del=Number(e.target.dataset.del);if(del&&confirm("이 종목을 삭제할까요?")){data.stocks=data.stocks.filter(x=>x.id!==del);save()}};
$("saveStock").onclick=e=>{e.preventDefault();let id=Number($("stockId").value);let s={id:id||Date.now(),market:$("market").value,name:$("name").value,code:$("code").value,qty:n($("qty").value),avg:n($("avg").value),price:$("price").value,change:$("change").value};if(!s.name||!s.code)return alert("종목명과 코드를 입력하세요.");if(id)data.stocks=data.stocks.map(x=>x.id===id?s:x);else data.stocks.push(s);$("stockDialog").close();save()};
$("addTrade").onclick=()=>{$("tradeForm").reset();$("tradeDate").value=new Date().toISOString().slice(0,10);$("tradeDialog").showModal()};
$("saveTrade").onclick=e=>{e.preventDefault();let t={id:Date.now(),date:$("tradeDate").value,name:$("tradeName").value,market:$("tradeMarket").value,side:$("side").value,qty:n($("tradeQty").value),price:n($("tradePrice").value),fee:n($("fee").value),memo:$("memo").value};if(!t.date||!t.name||!t.qty||!t.price)return alert("필수 항목을 입력하세요.");data.trades.push(t);let s=data.stocks.find(x=>x.name===t.name);if(!s){s={id:Date.now()+1,name:t.name,code:t.name,market:t.market,qty:0,avg:0,price:"",change:""};data.stocks.push(s)}if(t.side==="매수"){let total=n(s.qty)+t.qty;s.avg=total?(n(s.qty)*n(s.avg)+t.qty*t.price)/total:t.price;s.qty=total}else{s.qty=Math.max(0,n(s.qty)-t.qty)}$("tradeDialog").close();save()};
$("trades").onclick=e=>{let id=Number(e.target.dataset.tradedel);if(id&&confirm("거래 기록을 삭제할까요? (보유 수량은 자동 복구되지 않습니다)")){data.trades=data.trades.filter(t=>t.id!==id);save()}};
$("exportCsv").onclick=()=>download("investment-journal.csv","날짜,종목명,시장,구분,수량,가격,수수료,메모\n"+data.trades.map(t=>[t.date,t.name,t.market,t.side,t.qty,t.price,t.fee,t.memo].map(csv).join(",")).join("\n"));
function csv(v){return '"'+String(v??"").replace(/"/g,'""')+'"'}
function download(name,content,type="text/csv;charset=utf-8"){let a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff",content],{type}));a.download=name;a.click();URL.revokeObjectURL(a.href)}
$("backupJson").onclick=()=>download("my-stock-manager-backup.json",JSON.stringify(data,null,2),"application/json");
$("restoreJson").onchange=async e=>{try{let x=JSON.parse(await e.target.files[0].text());if(!Array.isArray(x.stocks)||!Array.isArray(x.trades))throw Error();data=x;save();alert("백업을 복원했습니다.")}catch{alert("올바른 백업 파일이 아닙니다.")}};
$("csvFile").onchange=async e=>{let txt=await e.target.files[0].text();let rows=txt.replace(/^\uFEFF/,"").split(/\r?\n/).filter(Boolean);let head=rows.shift().split(",").map(x=>x.trim().replace(/^"|"$/g,""));let idx=k=>head.findIndex(h=>h.includes(k));let added=0;for(let row of rows){let cols=row.match(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)?.map(x=>x.replace(/,$/,"").replace(/^"|"$/g,"").replace(/""/g,'"'))||[];let get=k=>cols[idx(k)]||"";let name=get("종목명")||get("종목");let side=get("구분");let qty=n(get("수량"));let price=n(get("가격")||get("단가"));if(name&&qty&&price){data.trades.push({id:Date.now()+added,date:get("날짜"),name,market:"한국",side:side.includes("매도")?"매도":"매수",qty,price,fee:n(get("수수료")),memo:"CSV 가져오기"});added++}}save();alert(`${added}건의 거래를 가져왔습니다. 시장 구분과 통화는 가져온 뒤 확인하세요.`);e.target.value=""};
$("clearData").onclick=()=>{if(confirm("모든 종목과 거래기록을 삭제할까요? 먼저 백업하는 것을 권장합니다.")){data={stocks:[],trades:[],fx:1400};save()}};
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferredPrompt=e;$("installBtn").hidden=false});
$("installBtn").onclick=async()=>{if(deferredPrompt){deferredPrompt.prompt();await deferredPrompt.userChoice;deferredPrompt=null;$("installBtn").hidden=true}else alert("브라우저 메뉴에서 '앱 설치' 또는 '홈 화면에 추가'를 선택하세요.")};
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js"));
render();
refreshQuotes();
startQuotePolling();
startFxPolling();
