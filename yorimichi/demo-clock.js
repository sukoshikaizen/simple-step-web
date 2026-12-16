(function(root){
 'use strict';
 const NativeDate=root.Date,key='yorimichi-demo-day-offset';
 let offset=0;try{offset=Number(localStorage.getItem(key))||0;}catch{}
 if(!Number.isInteger(offset)||offset<0||offset>36500)offset=0;
 const now=()=>{const d=new NativeDate();d.setDate(d.getDate()+offset);return d.getTime();};
 class DemoDate extends NativeDate{constructor(...args){super(...(args.length?args:[now()]));}static now(){return now();}}
 root.Date=DemoDate;
 root.YorimichiDemoClock={offset,advance(){try{localStorage.setItem(key,String(offset+1));root.location.reload();}catch{root.alert('デモ日付を保存できませんでした。ブラウザの保存設定を確認してください。');}},reset(){try{localStorage.removeItem(key);}catch{}}};
})(globalThis);
