/**
 * 後台專用樣式：中性石墨色加液態金屬邊（同前台導覽列 A 曜石的細邊），不用酒紅，和前台區隔。
 * 電腦與平板橫向為主：整頁固定在一個畫面裡，內容多的方塊自己捲；窄螢幕改成一欄往下捲。
 */
const METAL = 'linear-gradient(170deg,rgba(255,244,230,.50),rgba(255,244,230,.07) 30%,rgba(255,244,230,.03) 70%,rgba(255,244,230,.20))';

export const ADMIN_CSS = `
.bs{position:fixed;inset:0;z-index:1;display:flex;flex-direction:column;overflow:hidden;color:var(--t1);
  background:radial-gradient(120% 80% at 80% -10%,#26262a 0,#121214 45%,#09090a 80%);container-type:inline-size}
.bs::after{content:'';position:absolute;inset:0;pointer-events:none;opacity:.05;mix-blend-mode:overlay;z-index:0;
  background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")}
.bs .en{font-family:var(--en);font-weight:500;letter-spacing:.24em;text-transform:uppercase;font-size:11px;color:var(--t3)}
.bs .mut{color:var(--t2);font-size:14px}.bs .fnt{color:var(--t3);font-size:12px;line-height:1.6}
.bs .row{display:flex;align-items:center;gap:10px}

/* 頂部 */
.bs .hd{position:relative;z-index:2;display:flex;align-items:center;gap:28px;padding:16px 28px;border-bottom:1px solid rgba(255,244,230,.08)}
.bs .logo{font-family:'Syne',var(--en);font-weight:700;font-size:22px}.bs .logo span{font-family:var(--en);font-weight:400}
.bs .nav{display:flex;gap:4px;padding:4px;border-radius:12px;background:rgba(40,40,44,.6);border:1px solid rgba(255,244,230,.16);box-shadow:inset 0 1px 0 rgba(255,244,230,.18)}
.bs .nav button{all:unset;cursor:pointer;font-size:13px;padding:7px 16px;border-radius:9px;color:var(--t3);transition:background .2s,color .2s}
.bs .nav button.on{background:rgba(255,244,230,.1);color:var(--t1)}
.bs .nav .live{display:inline-block;width:6px;height:6px;border-radius:9px;background:var(--candle);margin-left:6px;vertical-align:2px;box-shadow:0 0 8px var(--candle);animation:pulse 1.6s ease-in-out infinite}
.bs .hd .r{margin-left:auto;display:flex;gap:12px;align-items:center}
.bs .chip{border:1px solid rgba(242,201,138,.5);color:var(--candle);border-radius:99px;padding:3px 10px;font-size:12px}
.bs .lnk{all:unset;cursor:pointer;font-size:12px;color:var(--t3)}

/* 分頁格線 */
.bs .pane{position:relative;z-index:1;flex:1;min-height:0;display:grid;grid-template-columns:repeat(12,minmax(0,1fr));grid-template-rows:repeat(3,minmax(0,1fr));gap:14px;padding:20px 28px 24px}
.bs .t{position:relative;isolation:isolate;min-width:0;min-height:0;overflow:hidden;display:flex;flex-direction:column;border-radius:16px;padding:16px 18px;
  background:linear-gradient(180deg,rgba(44,44,48,.55),rgba(14,14,16,.7));box-shadow:0 14px 30px rgba(0,0,0,.45),inset 0 10px 18px -12px rgba(255,244,230,.10)}
.bs .t::before{content:'';position:absolute;inset:0;border-radius:inherit;padding:1px;pointer-events:none;background:${METAL};
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude}
.bs .t h3{display:flex;justify-content:space-between;align-items:center;gap:10px;margin:0 0 12px;font-family:var(--en);font-weight:500;font-size:11px;letter-spacing:.24em;text-transform:uppercase;color:var(--t3)}
.bs .t h3 i{font-style:normal;font-family:'Noto Sans TC',sans-serif;letter-spacing:.06em;text-transform:none;font-size:12px;text-align:right}
.bs .scroll{flex:1;min-height:0;overflow:auto;margin-right:-6px;padding-right:6px}
.bs .big{font-family:var(--en);font-weight:300;font-size:54px;line-height:1;letter-spacing:-.02em}
.bs .big small{font-size:17px;color:var(--t3);font-weight:400;letter-spacing:0}
.bs .big.xl{font-size:64px}.bs .big.md{font-size:32px}
.bs .bar{height:4px;border-radius:9px;background:rgba(255,244,230,.08);overflow:hidden;margin-top:auto}.bs .bar i{display:block;height:100%;background:var(--candle)}
.bs .duo{margin-top:auto;display:grid;grid-template-columns:1fr 1fr;gap:18px}
.bs .list>div{display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid rgba(255,244,230,.07);font-size:13px}
.bs .list>div:last-child{border-bottom:0}
.bs .dot{width:6px;height:6px;border-radius:9px;background:var(--candle);flex:none}.bs .dot.ok{background:rgba(255,244,230,.25)}

/* 按鈕 */
.bs .btn{all:unset;box-sizing:border-box;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;border-radius:10px;padding:9px 14px;font-size:13px;color:var(--t1);
  border:1px solid rgba(255,244,230,.16);background:rgba(255,244,230,.03);transition:background .15s,transform var(--dur-press) var(--ease-press);white-space:nowrap}
.bs .btn:hover{background:rgba(255,244,230,.08)}.bs .btn:active{transform:scale(.97)}
.bs .btn:disabled{opacity:.4;cursor:default}
.bs .btn.s{background:var(--cream);color:#141414;border-color:var(--cream)}
.bs .btn.g{border-color:rgba(242,201,138,.5);color:var(--candle)}
.bs .btn.sm{padding:5px 10px;font-size:12px;border-radius:8px}
.bs .btn.danger{border-color:rgba(255,244,230,.4)}
.bs .tg2{display:flex;gap:4px}
.bs .tg2 button{all:unset;cursor:pointer;border:1px solid rgba(255,244,230,.14);border-radius:8px;padding:5px 11px;font-size:12px;color:var(--t3)}
.bs .tg2 button.on{background:var(--cream);color:#141414;border-color:var(--cream)}
.bs input,.bs select{font:inherit;font-size:13px;color:var(--t1);background:rgba(0,0,0,.25);border:1px solid rgba(255,244,230,.16);border-radius:9px;padding:8px 10px;color-scheme:dark}

/* 總覽 */
.bs .ov .o1{grid-column:1/6;grid-row:1/3}.bs .ov .o2{grid-column:6/10;grid-row:1/2}.bs .ov .o3{grid-column:10/13;grid-row:1/2}
.bs .ov .o4{grid-column:6/10;grid-row:2/3}.bs .ov .o5{grid-column:10/13;grid-row:2/4}.bs .ov .o6{grid-column:1/10;grid-row:3/4}
.bs .thumbs{flex:1;min-height:0;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}
.bs .thumb{all:unset;cursor:pointer;position:relative;border-radius:10px;overflow:hidden;background:#000}
.bs .thumb video{width:100%;height:100%;object-fit:cover;display:block;pointer-events:none}
.bs .thumb span{position:absolute;left:8px;bottom:6px;font-size:11px;color:var(--t1);text-shadow:0 1px 4px #000}
.bs .thumb.e{border:1px dashed rgba(255,244,230,.1);background:none;cursor:default}

/* 合唱 */
.bs .ch .c1{grid-column:1/9;grid-row:1/4}.bs .ch .c2{grid-column:9/13;grid-row:1/4}
.bs .mx{display:grid;gap:6px;align-items:center;min-width:620px}
.bs .mx .c{all:unset;box-sizing:border-box;aspect-ratio:4/3;border-radius:7px;overflow:hidden;border:1px dashed rgba(255,244,230,.13);position:relative;cursor:pointer;display:grid;place-items:center;text-align:center}
.bs .mx .c:disabled{cursor:default}.bs .mx .c.h{border:0;background:#000}
.bs .mx .c video{width:100%;height:100%;object-fit:cover;display:block;pointer-events:none}
.bs .mx .c.td{outline:1px solid var(--candle);outline-offset:1px}
.bs .mx .n{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bs .mx .d{text-align:center;font-family:var(--en);font-size:10px;letter-spacing:.18em;color:var(--t3)}
.bs .mx .d b{display:block;font-weight:400;font-family:'Noto Sans TC';letter-spacing:0;margin-top:3px}
.bs .mx .d.on{color:var(--candle)}

/* 交換禮物 */
.bs .ex .g1{grid-column:1/9;grid-row:1/4}.bs .ex .g2{grid-column:9/13;grid-row:1/2}.bs .ex .g3{grid-column:9/13;grid-row:2/3}.bs .ex .g4{grid-column:9/13;grid-row:3/4}
.bs .tbl{width:100%;border-collapse:collapse;font-size:13px}
.bs .tbl th{font-weight:400;color:var(--t3);text-align:left;padding:0 8px 8px;font-size:12px;border-bottom:1px solid rgba(255,244,230,.08);position:sticky;top:0;background:#161618}
.bs .tbl td{padding:10px 8px;border-bottom:1px solid rgba(255,244,230,.07);color:var(--t2);vertical-align:top}
.bs .tbl td:first-child{color:var(--t1);white-space:nowrap}
.bs .tbl td.kw{min-width:200px}.bs .tbl td.no,.bs .tbl .no{color:var(--t3)}
.bs .tbl td.act{white-space:nowrap;text-align:right}.bs .tbl td.act .btn{margin-left:4px}
.bs .tg{border:1px solid rgba(255,244,230,.16);border-radius:99px;padding:0 7px;font-size:11px;color:var(--t3);margin-left:6px}
.bs .edit{display:flex;gap:6px;align-items:center}.bs .edit input{width:130px;border-color:var(--candle);padding:5px 8px}
.bs .add{display:flex;gap:10px;padding-top:12px}.bs .add input{flex:1}
.bs .qrw{display:flex;gap:14px;align-items:center;flex:1;min-height:0}.bs .qrw img{width:104px;height:104px;border-radius:8px;flex:none}

/* 設定 */
.bs .st .s1{grid-column:1/7;grid-row:1/3}.bs .st .s2{grid-column:7/13;grid-row:1/2}.bs .st .s3{grid-column:7/13;grid-row:2/3}.bs .st .s4{grid-column:1/13;grid-row:3/4}
.bs .set>div{display:flex;align-items:center;gap:12px;padding:11px 0;border-bottom:1px solid rgba(255,244,230,.07)}
.bs .set>div:last-child{border-bottom:0}.bs .set .l{flex:1}.bs .set .l>div:first-child{font-size:14px}
.bs .warn{background:repeating-linear-gradient(135deg,rgba(255,255,255,.018) 0 10px,transparent 10px 20px),linear-gradient(180deg,rgba(44,44,48,.55),rgba(14,14,16,.7))}
.bs .tools{flex:1;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px}
.bs .tools>div{display:flex;flex-direction:column;gap:6px;align-items:flex-start}.bs .tools>div>:last-child{margin-top:8px}

/* 首映夜（整個畫面直接給大家看） */
.bs .lv{grid-template-rows:repeat(3,minmax(0,1fr)) auto}
.bs .lv .l1{grid-column:1/6;grid-row:1/4}.bs .lv .l2{grid-column:6/13;grid-row:1/3}.bs .lv .l3{grid-column:6/10;grid-row:3/4}.bs .lv .l4{grid-column:10/13;grid-row:3/4}
.bs .cd{position:relative;flex:1;min-height:0;display:grid;place-items:center}
.bs .cd svg{width:min(100%,440px);max-height:100%;aspect-ratio:1;transform:rotate(-90deg)}
.bs .cd circle{fill:none;stroke-width:6}.bs .cd .tr{stroke:rgba(255,244,230,.08)}
.bs .cd .pg{stroke:var(--candle);stroke-linecap:round;stroke-dasharray:578;transition:stroke-dashoffset .25s linear}
.bs .cdn{position:absolute;font-family:var(--en);font-weight:200;font-size:clamp(90px,13cqw,190px);line-height:1;color:var(--cream);letter-spacing:-.04em}
.bs .cdn.hot{color:var(--candle)}.bs .cdn small{font-size:24px;color:var(--t3);margin-left:6px;letter-spacing:0;font-weight:300}
.bs .phase{flex:1;display:flex;flex-direction:column;justify-content:center;gap:12px}
.bs .ph-zh{font-size:clamp(44px,6cqw,84px);font-weight:300;letter-spacing:.06em}
.bs .lot .lotin{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}
.bs .lot .lotl{display:flex;flex-direction:column;min-height:0}
.bs .lot .k{font-size:clamp(34px,4.2cqw,62px);line-height:1.45;letter-spacing:.08em;margin-top:4px}
.bs .lot .line{font-size:clamp(16px,1.6cqw,22px);color:var(--t2);margin-top:auto;line-height:1.5}
.bs .giftbox{width:100%;height:100%;min-height:180px}
.bs .twist,.bs .brand{flex:1;display:flex;flex-direction:column;justify-content:center;gap:10px}
.bs .ttl{font-family:var(--en);font-weight:300;font-size:clamp(40px,5cqw,72px);letter-spacing:-.01em}
.bs .brand .neon{font-family:var(--en);font-size:clamp(56px,7cqw,104px);line-height:.95}
.bs .urow{display:flex;gap:14px;align-items:baseline;padding:10px 0;border-bottom:1px solid rgba(255,244,230,.07);font-size:15px}
.bs .urow>:first-child{flex:1}
.bs .bid{font-family:var(--en);font-weight:200;font-size:clamp(56px,6.6cqw,100px);line-height:.95;letter-spacing:-.03em}
.bs .bid small{font-size:22px;color:var(--t3);font-weight:300;letter-spacing:0}
.bs .hist{display:flex;gap:14px;margin-top:auto;font-size:12px;color:var(--t3);flex-wrap:wrap}
.bs .lots{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;margin-top:auto}
.bs .lots i{aspect-ratio:1;border-radius:8px;box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 4px 10px rgba(0,0,0,.4)}
.bs .lots i.d{opacity:.35}.bs .lots i.n{outline:1px solid var(--candle);outline-offset:3px}
.bs .lots i.u{opacity:.5;outline:1px dashed rgba(255,244,230,.4);outline-offset:2px}.bs .lots i.e{border:1px dashed rgba(255,244,230,.12);box-shadow:none}
.bs .cbar{grid-column:1/13;display:flex;align-items:center;gap:10px;flex-wrap:wrap;border:1px solid rgba(255,244,230,.16);border-radius:14px;padding:10px 12px;background:rgba(20,20,22,.8);box-shadow:inset 0 1px 0 rgba(255,244,230,.16)}
.bs .stp{font-size:12px;color:var(--candle);border:1px solid rgba(242,201,138,.4);border-radius:8px;padding:6px 10px}
.bs .peek{position:absolute;right:0;bottom:calc(100% + 10px);min-width:260px;padding:14px 16px;border-radius:12px;background:#1b1b1e;border:1px solid rgba(242,201,138,.45);box-shadow:0 14px 30px rgba(0,0,0,.6);display:flex;flex-direction:column;gap:8px;font-size:15px;z-index:5}
.bs .drawer{position:absolute;inset:0;z-index:6;background:rgba(0,0,0,.45);display:flex;justify-content:flex-end;padding:20px 28px 24px}
.bs .drawer>.t{width:min(460px,100%);height:100%}

.bs .modal{position:fixed;inset:0;z-index:50;background:rgba(6,6,7,.88);display:grid;place-items:center;padding:20px}
.bs .toast{bottom:24px}

/* 平板直式與手機：一欄往下捲 */
@media (max-width:900px){
  .bs{overflow:auto}
  .bs .hd{flex-wrap:wrap;gap:10px;padding:14px 16px}
  .bs .nav{order:3;width:100%;overflow-x:auto}.bs .nav button{flex:1;text-align:center;padding:7px 4px;white-space:nowrap;font-size:12px}
  .bs .pane{display:flex;flex-direction:column;flex:none;padding:14px 16px 28px;gap:12px}
  .bs .t{flex:none;max-height:none}.bs .scroll{overflow:visible;flex:none}
  .bs .thumbs{grid-template-columns:repeat(3,minmax(0,1fr))}.bs .thumb{aspect-ratio:4/3}
  .bs .tools{grid-template-columns:1fr 1fr}
  .bs .lot .lotin{grid-template-columns:1fr}.bs .giftbox{height:220px}
  .bs .cd svg{width:min(100%,300px)}
  .bs .drawer{position:fixed;padding:12px}
  .bs .mx{min-width:560px}.bs .ch .c1 .scroll{overflow-x:auto}
}

/* 首映夜：三欄（階段＋禮物清單｜這份禮物｜倒數＋出價），整塊置中，不滿版 */
.bs .tn{display:flex;flex-direction:column;justify-content:center;align-items:center;gap:14px}
.bs .tn .g3{width:min(1160px,100%);height:min(520px,calc(100% - 76px));display:grid;grid-template-columns:270px minmax(0,1fr) 270px;gap:14px}
.bs .tn .col{display:flex;flex-direction:column;gap:14px;min-height:0}
.bs .tn .grow{flex:1}
.bs .tn .ph-zh{font-size:28px;font-weight:300;letter-spacing:.04em;margin:0 0 4px}
.bs .tn .col>.t:first-child{flex:none}
.bs .tn .ph-zh+p{margin:0}
.bs .tn .glist{display:flex;flex-direction:column;overflow:auto;min-height:0;padding:0 5px;margin:0 -5px}
.bs .tn .glist>div{display:flex;align-items:center;gap:11px;padding:7px 0}
.bs .tn .glist i{flex:none;width:16px;height:16px;border-radius:4px;box-shadow:inset 0 1px 0 rgba(255,255,255,.18)}
.bs .tn .glist b{flex:1;font-weight:400;font-size:13px;color:var(--t1)}
.bs .tn .glist small{font-size:11px;color:var(--t3);white-space:nowrap}
.bs .tn .glist .done b{color:var(--t3)}
.bs .tn .glist>div:not(.on):not(.done) b{color:var(--t2)}
.bs .tn .glist .on b,.bs .tn .glist .on small{color:var(--candle)}
.bs .tn .glist .on i{outline:1px solid var(--candle);outline-offset:2px}
.bs .tn .live{margin-top:auto;padding-top:8px;text-align:right}
.bs .tn .lot{background:radial-gradient(60% 55% at 50% 42%,rgba(242,201,138,.06),transparent 70%),rgba(255,255,255,.02)}
.bs .tn .stage{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;position:relative}
.bs .tn .giftbox{width:200px;height:190px;min-height:0;flex:none;margin-bottom:18px}
.bs .tn .lot .k{display:flex;flex-wrap:wrap;justify-content:center;gap:4px 14px;font-size:21px;line-height:1.4;letter-spacing:.02em;font-weight:300;margin:0}
.bs .tn .lot .line{font-size:13.5px;color:var(--t2);margin:10px 0 0;line-height:1.6}
.bs .tn .stage .foot{position:absolute;bottom:0;left:0;right:0;font-size:11px;color:var(--t3);margin:0}
.bs .tn .ttl{font-size:clamp(30px,3.4cqw,48px)}.bs .tn .brand .neon{font-size:clamp(44px,5cqw,72px)}
.bs .tn .cd{flex:none;margin:6px 0 10px}
.bs .tn .cd svg{width:132px;height:132px}
.bs .tn .cd circle{stroke-width:4}
.bs .tn .cdn{font-size:46px}
.bs .tn .bid{font-size:40px;line-height:1}.bs .tn .bid small{font-size:12px}
.bs .tn .hist{display:flex;flex-direction:column;gap:0;margin:0;font-size:13px;color:var(--t1)}
.bs .tn .hist>div{display:flex;justify-content:space-between;padding:8px 0;border-top:1px solid rgba(255,244,230,.07)}
.bs .tn .hist>div span:last-child{color:var(--t3)}
.bs .tn .cbar{width:min(1160px,100%);border-radius:99px;padding:8px 10px 8px 14px}
.bs .tn .cbar.in{width:auto;flex:none;flex-wrap:wrap;gap:8px;margin:14px -6px -4px;border-radius:12px;padding:8px 8px 8px 10px;background:rgba(0,0,0,.25);box-shadow:none;border-color:rgba(255,244,230,.1)}
.bs .tn .cbar.in .btn{padding:7px 12px;font-size:12.5px;flex:none}
.bs .tn .cbar.in .stp{flex:none}
.bs .tn .cbar.in .hint{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bs .tn .util{display:flex;gap:6px;flex-wrap:wrap;margin-top:14px}
.bs .tn .util .btn{padding:6px 10px;font-size:12px}
.bs .tn .util .peek{left:0;right:auto;top:calc(100% + 8px);bottom:auto;z-index:5}
.bs .tn .col>.t:first-child{overflow:visible;z-index:3}
.bs .tn .cbar .btn{border-radius:99px}
@media (max-width:900px){
  .bs .tn .g3{grid-template-columns:1fr;height:auto}
  .bs .tn .cbar{border-radius:14px}
}

/* 12/14 改版：左側導覽（標上各分頁進度）＋右邊單欄由上往下讀；首映夜維持三欄 */
.bs{flex-direction:row}
.bs .sb{position:relative;z-index:2;flex:none;width:220px;display:flex;flex-direction:column;gap:4px;padding:26px 16px 22px;border-right:1px solid rgba(255,244,230,.08);background:rgba(10,10,12,.35)}
.bs .sb .logo{margin:0 10px 26px}
.bs .sb .nav{flex-direction:column;gap:2px;padding:0;background:none;border:0;box-shadow:none}
.bs .sb .nav button{display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;font-size:14px;color:var(--t3)}
.bs .sb .nav button:hover{background:rgba(255,244,230,.05);color:var(--t2)}
.bs .sb .nav button.on{background:rgba(255,244,230,.09);color:var(--t1);box-shadow:inset 0 1px 0 rgba(255,244,230,.12)}
.bs .sb .nav small{font-size:11px;color:var(--t3);font-variant-numeric:tabular-nums}
.bs .sb .nav button.on small{color:var(--t2)}
.bs .sb-ft{margin-top:auto;display:flex;flex-direction:column;align-items:flex-start;gap:10px;padding:0 10px}
.bs .mn{position:relative;z-index:1;flex:1;min-width:0;display:flex;flex-direction:column;overflow:hidden}
.bs .pane.flow{display:flex;flex-direction:column;gap:14px;overflow:auto;padding:30px 40px 48px}
.bs .pane.flow>*{width:100%;max-width:920px;flex:none}
.bs .pane.flow .t{max-height:none;overflow:visible}
.bs .pane.flow .scroll{overflow:visible;flex:none;margin:0;padding:0}
.bs .ttl-row{display:flex;flex-direction:column;gap:6px;margin-bottom:4px}
.bs .ttl-row .hero{font-family:var(--en);font-weight:200;font-size:52px;line-height:1.05;letter-spacing:-.02em}
.bs .ttl-row .hero small{font-size:.62em;color:var(--t3)}
.bs .prog>div{display:grid;grid-template-columns:110px minmax(0,1fr) 90px;align-items:center;gap:16px;padding:12px 0;border-top:1px solid rgba(255,244,230,.07);font-size:14px}
.bs .prog>div:first-child{border-top:0;padding-top:2px}
.bs .prog .bar{margin:0;height:3px}.bs .prog .bar i{background:var(--cream)}
.bs .prog b{font-weight:400;text-align:right;font-variant-numeric:tabular-nums}
.bs .ch.flow .mx{max-width:680px;min-width:0}
.bs .flow .thumbs{flex:none}.bs .flow .thumb{aspect-ratio:3/4}
.bs .ch.flow .c2,.bs .ch.flow .c1{grid-column:auto;grid-row:auto}
.bs .ex.flow .g1,.bs .ex.flow .g2,.bs .ex.flow .g3,.bs .ex.flow .g4{grid-column:auto;grid-row:auto}
.bs .st.flow .s1,.bs .st.flow .s2,.bs .st.flow .s3,.bs .st.flow .s4{grid-column:auto;grid-row:auto}
.bs .flow .tools{grid-template-columns:repeat(2,minmax(0,1fr))}
.bs .flow .tbl th{background:#19191b}
.bs .tn{padding:24px 32px}
.bs .sb.folded ~ .mn .tn{padding-top:68px}
@media (max-width:900px){
  .bs{flex-direction:column;overflow:auto}
  .bs .sb{width:auto;flex-direction:row;align-items:center;gap:10px;padding:12px 14px;border-right:0;border-bottom:1px solid rgba(255,244,230,.08);flex-wrap:wrap}
  .bs .sb .logo{margin:0}
  .bs .sb .nav{order:3;width:100%;flex-direction:row;overflow-x:auto}
  .bs .sb .nav button{flex:1;justify-content:center;gap:6px;padding:7px 6px;font-size:12px;white-space:nowrap}
  .bs .sb .nav small{display:none}
  .bs .sb-ft{margin:0 0 0 auto;flex-direction:row;align-items:center;padding:0}
  .bs .mn{overflow:visible}
  .bs .pane.flow{padding:16px 16px 28px;overflow:visible}
  .bs .prog>div{grid-template-columns:80px minmax(0,1fr) 64px;gap:10px}
  .bs .flow .tools{grid-template-columns:1fr}
}

/* 12/14：側邊選單可以收合；首映夜跟著放大填滿 */
.bs .sb{transition:margin-left .28s ease}
.bs .sb.folded{margin-left:-220px}
.bs .sb-hd{display:flex;align-items:center;justify-content:space-between;margin-bottom:26px}
.bs .sb .sb-hd .logo{margin:0 0 0 10px}
.bs .sb-fold{all:unset;cursor:pointer;width:30px;height:30px;border-radius:8px;display:grid;place-items:center;color:var(--t3)}
.bs .sb-fold:hover{background:rgba(255,244,230,.06);color:var(--t1)}
.bs .sb-open{all:unset;cursor:pointer;position:fixed;top:16px;left:16px;z-index:5;display:flex;align-items:center;gap:8px;padding:8px 14px 8px 12px;border-radius:99px;font-size:12px;color:var(--t2);background:rgba(30,30,34,.8);border:1px solid rgba(255,244,230,.14);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}
.bs .sb-open:hover{color:var(--t1)}
.bs .tn{padding:24px 32px}
.bs .sb.folded ~ .mn .tn{padding-top:68px}
.bs .tn .g3{width:min(1640px,100%);height:min(900px,100%);grid-template-columns:clamp(260px,21%,340px) minmax(0,1fr) clamp(260px,21%,340px);gap:16px}
.bs .tn .ph-zh{font-size:clamp(28px,2.4vw,40px)}
.bs .tn .glist b{font-size:clamp(13px,1vw,15px)}.bs .tn .glist small{font-size:clamp(11px,.85vw,13px)}
.bs .tn .glist i{width:clamp(16px,1.2vw,20px);height:clamp(16px,1.2vw,20px)}
.bs .tn .giftbox{width:clamp(200px,20vw,340px);height:clamp(190px,19vw,320px);margin-bottom:22px}
.bs .tn .lot .k{font-size:clamp(21px,2vw,34px)}
.bs .tn .lot .line{font-size:clamp(13.5px,1.1vw,18px)}
.bs .tn .cd svg{width:clamp(132px,11vw,200px);height:clamp(132px,11vw,200px)}
.bs .tn .cdn{font-size:clamp(46px,4vw,72px)}
.bs .tn .bid{font-size:clamp(40px,3.6vw,64px)}
.bs .tn .hist{font-size:clamp(13px,1vw,15px)}
.bs .tn .stage .go{margin-top:26px;padding:14px 34px;font-size:15px;letter-spacing:.2em;border-radius:99px}
@media (max-width:900px){.bs .sb.folded{margin-left:0}.bs .sb-open,.bs .sb-fold{display:none}}
`;
