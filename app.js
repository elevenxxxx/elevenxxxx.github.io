(function () {
  var canvas = document.getElementById('cv');
  var ctx = canvas.getContext('2d', { willReadFrequently: true });
  var chartDom = document.getElementById('chart');
  var myChart = echarts.init(chartDom);
  var currentImg = null;
  var lastResult = null;

  // sRGB <-> Linear
  function srgbToLinear(c) {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  function linearToSrgb(c) {
    c = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    return Math.round(Math.min(255, Math.max(0, c * 255)));
  }

  // RGB <-> LAB
  function rgbToLab(r, g, b) {
    var R = srgbToLinear(r), G = srgbToLinear(g), B = srgbToLinear(b);
    var X = R*0.4124564 + G*0.3575761 + B*0.1804375;
    var Y = R*0.2126729 + G*0.7151522 + B*0.072175;
    var Z = R*0.0193339 + G*0.119192  + B*0.9503041;
    X/=0.95047; Y/=1.0; Z/=1.08883;
    var fx = X>0.008856 ? Math.pow(X,1/3) : 7.787*X+16/116;
    var fy = Y>0.008856 ? Math.pow(Y,1/3) : 7.787*Y+16/116;
    var fz = Z>0.008856 ? Math.pow(Z,1/3) : 7.787*Z+16/116;
    return [116*fy-16, 500*(fx-fy), 200*(fy-fz)];
  }
  function labToRgb(L, a, b) {
    var fy=(L+16)/116, fx=fy+a/500, fz=fy-b/200;
    var xr=fx>0.206897?fx*fx*fx:(fx-16/116)/7.787;
    var yr=fy>0.206897?fy*fy*fy:(fy-16/116)/7.787;
    var zr=fz>0.206897?fz*fz*fz:(fz-16/116)/7.787;
    var X=xr*0.95047, Y=yr*1.0, Z=zr*1.08883;
    var R=X*3.2404542+Y*-1.5371385+Z*-0.4985314;
    var G=X*-0.969266 +Y*1.8760108+Z*0.041556;
    var B=X*0.0556434 +Y*-0.2040259+Z*1.0572252;
    return [linearToSrgb(R), linearToSrgb(G), linearToSrgb(B)];
  }

  function dist(a, b) {
    var s=0;
    for(var i=0;i<a.length;i++) s+=(a[i]-b[i])*(a[i]-b[i]);
    return Math.sqrt(s);
  }

  // k-means
  function kmeans(points, k, maxIter) {
    var n=points.length, dim=points[0].length;
    var centroids=[], picked={}, guard=0;
    while(centroids.length<k && guard<n*3){
      guard++;
      var idx=(Math.random()*n)|0;
      if(picked[idx]) continue;
      picked[idx]=1;
      centroids.push(points[idx].slice());
    }
    while(centroids.length<k) centroids.push(points[(Math.random()*n)|0].slice());
    var labels=new Array(n);
    for(var iter=0;iter<maxIter;iter++){
      var i,j,d,best,bestD;
      for(i=0;i<n;i++){
        best=0; bestD=Infinity;
        for(j=0;j<k;j++){
          d=dist(points[i],centroids[j]);
          if(d<bestD){bestD=d;best=j;}
        }
        labels[i]=best;
      }
      var sums=[], counts=[];
      for(j=0;j<k;j++){sums.push(new Array(dim).fill(0));counts.push(0);}
      for(i=0;i<n;i++){var c=labels[i];counts[c]++;for(j=0;j<dim;j++) sums[c][j]+=points[i][j];}
      var moved=false;
      for(j=0;j<k;j++){
        if(!counts[j]){centroids[j]=points[(Math.random()*n)|0].slice();moved=true;continue;}
        var nc=[];
        for(var t=0;t<dim;t++) nc.push(sums[j][t]/counts[j]);
        if(dist(nc,centroids[j])>1e-4) moved=true;
        centroids[j]=nc;
      }
      if(!moved) break;
    }
    return {centroids,labels};
  }

  function samplePixels(img, maxN) {
    var w=Math.min(img.naturalWidth,320);
    var h=Math.round((img.naturalHeight/img.naturalWidth)*w);
    canvas.width=w; canvas.height=h;
    ctx.drawImage(img,0,0,w,h);
    var data=ctx.getImageData(0,0,w,h).data;
    var total=w*h, stride=Math.max(1,Math.ceil(total/maxN));
    var list=[];
    for(var i=0;i<total;i+=stride){
      var px=i*4;
      list.push([data[px],data[px+1],data[px+2]]);
    }
    return list;
  }

  function runCluster() {
    if(!currentImg) return;
    // 隐藏占位文字
    document.getElementById('placeholder').style.display='none';
    var k=parseInt(document.getElementById('kVal').value,10);
    if(k<5) k=5; if(k>16) k=16;
    document.getElementById('kVal').value=k;
    var space=document.getElementById('colorSpace').value;
    var rgbSamples=samplePixels(currentImg,10000);
    var points=space==='lab'
      ? rgbSamples.map(p=>rgbToLab(p[0],p[1],p[2]))
      : rgbSamples.map(p=>[p[0],p[1],p[2]]);
    var km=kmeans(points,k,40);
    var counts=new Array(k).fill(0);
    for(var i=0;i<km.labels.length;i++) counts[km.labels[i]]++;
    var displayRgb=[];
    for(i=0;i<k;i++){
      if(space==='lab'){
        displayRgb.push(labToRgb(km.centroids[i][0],km.centroids[i][1],km.centroids[i][2]));
      } else {
        displayRgb.push([Math.round(km.centroids[i][0]),Math.round(km.centroids[i][1]),Math.round(km.centroids[i][2])]);
      }
    }
    lastResult={k,counts,rgb:displayRgb,space};
    drawChart();
    paintSwatches();
  }

  function rgbToHex(r,g,b){
    return '#'+[r,g,b].map(x=>{var h=Math.round(x).toString(16);return h.length===1?'0'+h:h;}).join('');
  }

  function drawChart() {
    if(!lastResult) return;
    var {counts,rgb,k}=lastResult;
    var names=Array.from({length:k},(_,i)=>'c'+(i+1));
    var hexes=rgb.map(c=>rgbToHex(c[0],c[1],c[2]));
    var type=document.getElementById('chartType').value;
    var opt;
    if(type==='pie'){
      opt={
        tooltip:{trigger:'item',formatter:'{b}: {c}px ({d}%)'},
        series:[{
          type:'pie', radius:['30%','62%'],
          data:counts.map((v,i)=>({value:v,name:names[i],itemStyle:{color:hexes[i]}})),
          label:{formatter:'{b}\n{d}%',fontSize:11},
          itemStyle:{borderRadius:4,borderColor:'#fff',borderWidth:2}
        }]
      };
    } else {
      opt={
        tooltip:{},
        grid:{left:40,right:16,top:16,bottom:28},
        xAxis:{type:'category',data:names,axisLine:{lineStyle:{color:'#ddd'}},axisTick:{show:false},axisLabel:{color:'#888'}},
        yAxis:{type:'value',splitLine:{lineStyle:{color:'#f0f0ee'}},axisLabel:{color:'#888'}},
        series:[{
          type:'bar',barMaxWidth:40,
          data:counts.map((v,i)=>({value:v,itemStyle:{color:hexes[i],borderRadius:[4,4,0,0]}}))
        }]
      };
    }
    myChart.setOption(opt,true);
  }

  // 色板，带 hex 文字
  function paintSwatches() {
    var box=document.getElementById('swatches');
    box.innerHTML='';
    if(!lastResult) return;
    lastResult.rgb.forEach(function(c,i){
      var hex=rgbToHex(c[0],c[1],c[2]);
      var wrap=document.createElement('div');
      wrap.className='sw-wrap';
      var sw=document.createElement('div');
      sw.className='sw';
      sw.style.background=hex;
      sw.title='c'+(i+1)+' '+lastResult.counts[i]+'px';
      var label=document.createElement('span');
      label.className='sw-hex';
      label.textContent=hex;
      wrap.appendChild(sw);
      wrap.appendChild(label);
      box.appendChild(wrap);
    });
  }

  // 文件读取
  document.getElementById('file').addEventListener('change',function(e){
    var f=e.target.files[0];
    if(!f) return;
    var reader=new FileReader();
    reader.onload=function(ev){
      var img=new Image();
      img.onload=function(){currentImg=img;runCluster();};
      img.src=ev.target.result;
    };
    reader.readAsDataURL(f);
  });

  // 参数变化
  var kEl=document.getElementById('kVal');
  kEl.addEventListener('change',runCluster);
  kEl.addEventListener('input',runCluster);
  document.getElementById('colorSpace').addEventListener('change',runCluster);
  document.getElementById('chartType').addEventListener('change',drawChart);
  document.getElementById('btnRecompute').addEventListener('click',runCluster);

  // AI 评价
  document.getElementById('btnAi').addEventListener('click',async function(){
    if(!lastResult){document.getElementById('aiOut').textContent='请先选图并完成聚类';return;}
    var base=document.getElementById('apiBase').value.replace(/\/$/,'');
    var key=document.getElementById('apiKey').value.trim();
    var out=document.getElementById('aiOut');
    out.textContent='请求中…';
    var hexes=lastResult.rgb.map(c=>rgbToHex(c[0],c[1],c[2]));
    var prompt = '以下是一张图片经过 k-means 聚类后提取的主要颜色（K=' + lastResult.k + '）：'
      + hexes.map((h, i) => 'c' + (i + 1) + '=' + h + '（占比约' + Math.round(lastResult.counts[i] / lastResult.counts.reduce((a,b)=>a+b,0) * 100) + '%）').join('、')
      + '。请结合这些颜色的占比和实际视觉效果，从色彩美学角度分析这组配色是否和谐，说明主色调和点缀色的关系，给出2-3句具体的评价。';
    try {
        var res = await fetch(base + '/chat/completions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
            body: JSON.stringify({
            model: document.getElementById('apiModel').value || 'gpt-3.5-turbo',
            messages: [{ role: 'user', content: prompt }]
            })
        });

        // 先拿原始文本，避免空响应时 .json() 直接崩
        var raw = await res.text();
        if (!raw || !raw.trim()) {
            out.textContent = '错误：服务器返回了空响应（HTTP ' + res.status + '）';
            return;
        }

        var json;
        try { json = JSON.parse(raw); }
        catch (e) {
            out.textContent = '错误：响应不是合法 JSON\n\n' + raw.slice(0, 300);
            return;
        }

        if (!res.ok) {
            out.textContent = '错误 ' + res.status + ': ' + (json.error?.message || JSON.stringify(json));
            return;
        }

        out.textContent = json.choices?.[0]?.message?.content || JSON.stringify(json);
        } catch (err) {
        out.textContent = '网络请求失败（可能是 CORS）: ' + err.message;
        }
  });

  window.addEventListener('resize',()=>myChart.resize());
})();