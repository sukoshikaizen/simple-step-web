(function(root){
 // Original turtle character, drawn and animated locally. Canvas capture creates
 // a real replayable WebM mini-video where MediaRecorder is supported.
 let recording=0,frame=0,lastURL=null;
 function play(canvas,video,onEnd){
  cancelAnimationFrame(frame);const token=++recording,ctx=canvas.getContext('2d');if(!ctx){onEnd();return;}
  canvas.hidden=false;video.hidden=true;
  let recorder,stream;const chunks=[];
  if(canvas.captureStream&&root.MediaRecorder){try{stream=canvas.captureStream(24);recorder=new MediaRecorder(stream);recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};recorder.onstop=()=>{stream.getTracks().forEach(t=>t.stop());if(token!==recording||!chunks.length)return;if(lastURL)URL.revokeObjectURL(lastURL);lastURL=URL.createObjectURL(new Blob(chunks,{type:recorder.mimeType}));video.src=lastURL;video.hidden=false;canvas.hidden=true;};recorder.start();}catch{stream?.getTracks().forEach(t=>t.stop());}}
  const start=performance.now();
  function draw(now){
   const t=Math.min((now-start)/1000,4),bounce=Math.sin(t*5)*9*(1-t/5);
   ctx.clearRect(0,0,640,400);ctx.fillStyle='#eaf8dd';ctx.fillRect(0,0,640,400);
   ctx.fillStyle='#cde6b9';ctx.beginPath();ctx.ellipse(320,331,145,19,0,0,Math.PI*2);ctx.fill();
   const circle=(x,y,r,c)=>{ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()};
   ctx.save();ctx.translate(320,230+bounce);ctx.rotate(Math.sin(t*4)*.045);
   circle(-77,55,24,'#65b57c');circle(61,55,24,'#65b57c');circle(-76,-10,23,'#65b57c');
   ctx.save();ctx.translate(88,-21);ctx.rotate(Math.sin(t*8)*.5);ctx.fillStyle='#65b57c';ctx.beginPath();ctx.ellipse(0,-17,17,38,-.4,0,Math.PI*2);ctx.fill();ctx.restore();
   circle(0,5,86,'#247a56');circle(0,5,69,'#8dce66');
   ctx.strokeStyle='#4e9f51';ctx.lineWidth=5;ctx.beginPath();for(let i=0;i<=6;i++){const a=i*Math.PI/3;const x=Math.cos(a)*36,y=Math.sin(a)*36+5;i?ctx.lineTo(x,y):ctx.moveTo(x,y)}ctx.stroke();
   circle(0,-85,58,'#80c990');circle(-21,-94,6,'#183e31');circle(21,-94,6,'#183e31');circle(-35,-76,9,'#f0ad99');circle(35,-76,9,'#f0ad99');
   ctx.strokeStyle='#183e31';ctx.lineWidth=4;ctx.beginPath();ctx.arc(0,-85,20,.15,Math.PI-.15);ctx.stroke();ctx.restore();
   for(let i=0;i<20;i++){const x=(i*137+Math.sin(t+i)*30)%640,y=((i*61+t*55)%420)-20;ctx.save();ctx.translate(x,y);ctx.rotate(t+i);ctx.fillStyle=['#f4c84f','#88bdf0','#ed9bb8','#6abb88'][i%4];ctx.fillRect(-4,-5,8,12);ctx.restore();}
   ctx.textAlign='center';ctx.fillStyle='#247a56';ctx.font='bold 28px sans-serif';ctx.fillText(t<1.4?'やったね！':t<2.8?'今日も、ひとマス。':'きみの一歩、見てたよ！',320,53);
   if(t<4&&token===recording){frame=requestAnimationFrame(draw);}else{if(recorder?.state==='recording')recorder.stop();onEnd();}
  }
  frame=requestAnimationFrame(draw);
  return ()=>{++recording;cancelAnimationFrame(frame);if(recorder?.state==='recording')recorder.stop();stream?.getTracks().forEach(t=>t.stop());};
 }
 root.HabitCelebration={play};
})(globalThis);
