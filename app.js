(function(){
  'use strict';
  var MODE = (window.RC_MODE === 'admin') ? 'admin' : 'view';
  var STATIC = !!window.RC_STATIC;
  var state = null;
  var ui = { projectId:'all', q:'', viewId:null };
  var app = document.getElementById('app');
  var toastEl = document.getElementById('toast');
  var toastTimer = null;
  var canManage = false;

  var ICON_DOC = '<svg width="18" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>';
  var ICON_SEARCH = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

  var ALLOWED_EXT = ['.html','.htm','.pdf','.txt','.md','.csv','.png','.jpg','.jpeg','.gif','.webp','.bmp','.doc','.docx','.wps','.xls','.xlsx','.et','.ppt','.pptx','.dps','.zip','.rar','.7z'];
  var ACCEPT = ALLOWED_EXT.join(',');
  var KIND_COLOR = { html:'#b08a6a', pdf:'#c0392b', doc:'#2b579a', sheet:'#217346', slide:'#c4551f', image:'#7a5c9e', text:'#6b6259', archive:'#8a6d3b' };

  function extOfName(n){
    var m = String(n || '').toLowerCase().match(/(\.[a-z0-9]+)$/);
    return m ? m[1] : '';
  }
  function iconFor(r){
    var ext = (r.ext || '.html').replace('.', '').toUpperCase();
    var color = KIND_COLOR[r.kind] || '#b08a6a';
    return '<div class="ic" style="color:' + color + '"><span style="font-size:10px;font-weight:700;letter-spacing:.2px">' + esc(ext) + '</span></div>';
  }

  function esc(s){
    return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
      return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c];
    });
  }
  function fmtSize(b){
    b = Number(b) || 0;
    if (b < 1024) return b + ' B';
    if (b < 1024*1024) return (b/1024).toFixed(1) + ' KB';
    return (b/1024/1024).toFixed(1) + ' MB';
  }
  function fmtTime(iso){
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d)) return '';
    function p(n){ return n<10?'0'+n:''+n; }
    return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes());
  }
  function toast(msg){
    toastEl.textContent = msg;
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function(){ toastEl.classList.remove('on'); }, 2400);
  }
  function api(path, opts){
    opts = opts || {};
    var cfg = { method: opts.method || 'GET', headers: {}, credentials: 'same-origin' };
    if (opts.json !== undefined){
      cfg.headers['Content-Type'] = 'application/json';
      cfg.body = JSON.stringify(opts.json);
    }
    return fetch(path, cfg).then(function(r){
      return r.json().catch(function(){ return {ok:false, message:'服务返回异常（'+r.status+'）'}; })
        .then(function(d){
          if (!r.ok || d.ok === false) throw new Error(d.message || ('请求失败（'+r.status+'）'));
          return d;
        });
    });
  }
  function fileUrl(r){
    if (STATIC) return 'files/' + r.id + (r.ext || '.html');
    return '/api/reports/' + encodeURIComponent(r.id) + '/content';
  }
  function dlUrl(r){
    if (STATIC) return fileUrl(r);
    return fileUrl(r) + '?download=1';
  }

  function load(){
    if (STATIC){
      state = window.RC_DATA || { site:{name:'报告中心',subtitle:''}, projects:[], reports:[] };
      canManage = false;
      render();
      return Promise.resolve();
    }
    return api('/api/state').then(function(d){
      state = d;
      canManage = (MODE === 'admin') && !!d.isAdmin;
      render();
    });
  }
  function copyText(text, isPublic){
    var tip = isPublic ? ('已复制公网链接（同事可用）：' + text)
                       : ('已复制本机链接（只有这台电脑能用）：' + text);
    if (navigator.clipboard && navigator.clipboard.writeText){
      return navigator.clipboard.writeText(text).then(function(){ toast(tip); })
        .catch(function(){ window.prompt('复制这个链接发给同事：', text); });
    }
    window.prompt('复制这个链接发给同事：', text);
  }

  /* ---------- 弹窗 ---------- */
  function modal(opts){
    var mask = document.createElement('div');
    mask.className = 'mask';
    mask.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true">' +
        '<h4>' + esc(opts.title) + '</h4>' +
        '<div class="body">' + (opts.body || '') + '</div>' +
        '<div class="foot"></div>' +
      '</div>';
    var foot = mask.querySelector('.foot');
    var bodyEl = mask.querySelector('.body');
    (opts.buttons || [{text:'关闭'}]).forEach(function(b){
      var el = document.createElement('button');
      el.className = 'btn ' + (b.cls || '');
      el.textContent = b.text;
      el.onclick = function(){
        if (b.onClick){
          var r = b.onClick({ body: bodyEl, close: function(){ close(); } });
          if (r === false) return;
        }
        if (b.keepOpen !== true) close();
      };
      foot.appendChild(el);
    });
    function close(){ mask.remove(); document.removeEventListener('keydown', onKey); }
    function onKey(e){ if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    mask.addEventListener('mousedown', function(e){ if (e.target === mask && opts.dismissable !== false) close(); });
    document.body.appendChild(mask);
    var first = bodyEl.querySelector('input,select,textarea');
    if (first) setTimeout(function(){ first.focus(); }, 60);
    return { el: mask, body: bodyEl, close: close };
  }
  function errBox(bodyEl, msg){
    var e = bodyEl.querySelector('.err');
    if (!e){ e = document.createElement('div'); e.className = 'err'; bodyEl.appendChild(e); }
    e.textContent = msg || '';
  }

  /* ---------- 管理端登录门 ---------- */
  function renderGate(message){
    app.innerHTML =
      '<div class="gate"><div class="gate-card">' +
        '<div class="gate-logo">报</div>' +
        '<h2>管理后台</h2>' +
        '<p class="sub">' + esc(state ? state.site.name : '报告中心') + ' · 仅管理员可上传与管理</p>' +
        '<div class="field"><label>管理密码</label><input type="password" id="gatePwd" placeholder="请输入管理密码"></div>' +
        '<div class="err" id="gateErr">' + esc(message || '') + '</div>' +
        '<button class="btn primary" id="gateBtn" style="width:100%;justify-content:center;margin-top:8px">进入管理后台</button>' +
        '<p class="hint" style="text-align:center">这个链接请只发给自己，不要转发到群里。</p>' +
      '</div></div>';
    var pwd = document.getElementById('gatePwd');
    var btn = document.getElementById('gateBtn');
    var err = document.getElementById('gateErr');
    function submit(){
      btn.disabled = true; btn.textContent = '登录中…';
      api('/api/login', { method:'POST', json:{ password: pwd.value || '' } }).then(function(){
        return load();
      }).then(function(){
        toast('登录成功');
      }).catch(function(e){
        err.textContent = e.message;
        btn.disabled = false; btn.textContent = '进入管理后台';
      });
    }
    btn.onclick = submit;
    pwd.addEventListener('keydown', function(e){ if (e.key === 'Enter') submit(); });
    setTimeout(function(){ pwd.focus(); }, 80);
  }

  /* ---------- 首页 ---------- */
  function currentProject(){
    if (ui.projectId === 'all') return null;
    return (state.projects || []).filter(function(p){ return p.id === ui.projectId; })[0] || null;
  }
  function visibleReports(){
    var pid = ui.projectId;
    var q = ui.q.trim().toLowerCase();
    return (state.reports || []).filter(function(r){
      if (pid !== 'all' && r.projectId !== pid) return false;
      if (q && r.title.toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }

  function render(){
    if (MODE === 'admin' && !canManage){ renderGate(); return; }
    if (ui.viewId){ renderViewer(); return; }
    var proj = currentProject();
    var list = visibleReports();
    var total = (state.reports || []).length;

    var sideItems = '<div class="pitem' + (ui.projectId==='all'?' active':'') + '" data-pid="all">' +
        '<span class="nm">全部报告</span><span class="ct">' + total + '</span></div>' +
      (state.projects || []).map(function(p){
        return '<div class="pitem' + (ui.projectId===p.id?' active':'') + '" data-pid="' + esc(p.id) + '">' +
          '<span class="nm">' + esc(p.name) + '</span>' +
          '<span class="ct">' + p.count + '</span>' +
          (canManage ? '<button class="more" data-pmore="' + esc(p.id) + '" title="项目操作">⋯</button>' : '') +
        '</div>';
      }).join('') +
      (canManage ? '<button class="newp" id="btnNewProject">＋ 新建项目</button>' : '');

    var rows = list.map(function(r){
      var dl = dlUrl(r);
      return '<div class="row" data-rid="' + esc(r.id) + '">' +
        iconFor(r) +
        '<div class="meta">' +
          '<div class="ttl" data-open="' + esc(r.id) + '">' + esc(r.title) +
            (r.version > 1 ? '<span class="v">v' + r.version + '</span>' : '') + '</div>' +
          '<div class="sub">' + esc(r.projectName) + ' / ' + esc(r.typeLabel || '文件') + ' / ' + fmtSize(r.size) + ' / 上传 ' + fmtTime(r.uploadedAt) + '</div>' +
        '</div>' +
        '<div class="act">' +
          (r.previewable
            ? '<button class="link" data-open="' + esc(r.id) + '">查看 ↗</button>'
            : '<a class="link" href="' + dl + '">下载 ↓</a>') +
          (canManage ? '<button class="link" data-rmore="' + esc(r.id) + '" title="管理文件">⋯</button>' : '') +
        '</div>' +
      '</div>';
    }).join('');

    var empty = '<div class="empty"><b>' + (ui.q ? '没有找到匹配的文件' : '这里还没有文件') + '</b>' +
      (ui.q ? '换个关键词，或切换到别的项目看看。' : (canManage ? '点右上角「上传」，把报告或 WPS / Office 文件放进来。' : '管理员上传后就能在这里看到。')) + '</div>';

    var rightSide;
    if (MODE === 'admin'){
      rightSide = '<span class="badge admin">管理后台</span>' +
        '<button class="btn ghost sm" id="btnCopyLink" title="复制只读查看链接发给同事">复制链接</button>' +
        '<button class="btn ghost sm" id="btnPublish" title="导出成静态站，可离线打开或上传到免费托管">发布静态站</button>' +
        '<button class="btn ghost sm" id="btnLogout">退出</button>' +
        '<button class="btn primary" id="btnUpload">上传文件</button>';
    } else {
      rightSide = '';
    }

    app.innerHTML =
      '<div class="top"><div class="top-in">' +
        '<div class="brand"><div class="logo">报</div><div>' +
          '<h1>' + esc(state.site.name) + '</h1><p>' + esc(state.site.subtitle) + '</p></div></div>' +
        '<div class="grow"></div>' +
        '<div class="search">' + ICON_SEARCH + '<input id="q" type="text" placeholder="搜索报告名称" value="' + esc(ui.q) + '"></div>' +
        rightSide +
      '</div></div>' +
      '<div class="wrap">' +
        '<aside class="side"><h3>文件项目</h3>' + sideItems +
          '<div class="tip">报告按项目归类，切换项目即可查看对应文件。</div>' +
        '</aside>' +
        '<main>' +
          '<div class="head"><h2>' + esc(proj ? proj.name : '全部报告') + '</h2>' +
            '<span class="n mono">' + list.length + ' 份报告</span></div>' +
          '<p class="desc">' + esc(proj ? (proj.desc || '这个项目下还没有填写说明。') : '按项目浏览报告，打开即可查看完整图表与明细。') + '</p>' +
          (list.length ? '<div class="list">' + rows + '</div>' : empty) +
        '</main>' +
      '</div>';

    var qEl = document.getElementById('q');
    if (qEl){
      var t = null;
      qEl.addEventListener('input', function(){
        clearTimeout(t);
        var v = qEl.value;
        t = setTimeout(function(){ ui.q = v; render(); var n = document.getElementById('q'); if (n){ n.focus(); n.setSelectionRange(v.length, v.length); } }, 260);
      });
    }
    Array.prototype.forEach.call(app.querySelectorAll('[data-pid]'), function(el){
      el.addEventListener('click', function(e){
        if (e.target.closest('[data-pmore]')) return;
        ui.projectId = el.getAttribute('data-pid'); ui.q = ''; render();
      });
    });
    Array.prototype.forEach.call(app.querySelectorAll('[data-pmore]'), function(el){
      el.addEventListener('click', function(e){ e.stopPropagation(); openProjectMenu(el.getAttribute('data-pmore')); });
    });
    Array.prototype.forEach.call(app.querySelectorAll('[data-open]'), function(el){
      el.addEventListener('click', function(){ location.hash = '#/report/' + el.getAttribute('data-open'); });
    });
    Array.prototype.forEach.call(app.querySelectorAll('[data-rmore]'), function(el){
      el.addEventListener('click', function(e){ e.stopPropagation(); openReportMenu(el.getAttribute('data-rmore')); });
    });
    var b;
    if ((b = document.getElementById('btnNewProject'))) b.onclick = openNewProject;
    if ((b = document.getElementById('btnUpload'))) b.onclick = function(){ openUpload(); };
    if ((b = document.getElementById('btnCopyLink'))) b.onclick = function(){
      var share = (state && state.publishUrl) ? state.publishUrl : (location.origin + '/');
      copyText(share, !!(state && state.publishUrl));
    };
    if ((b = document.getElementById('btnPublish'))) b.onclick = function(){ openPublish(); };
    if ((b = document.getElementById('btnLogout'))) b.onclick = function(){
      api('/api/logout', { method:'POST' }).then(function(){
        canManage = false;
        toast('已退出');
        load();
      });
    };
  }

  /* ---------- 一键发布 ---------- */
  function openPublish(){
    api('/api/publish').then(function(st){ publishModal(st); }).catch(function(e){ toast('读取发布设置失败：' + e.message); });
  }

  function providerName(p){
    return p === 'github' ? 'GitHub Pages' : (p === 'gitee' ? 'Gitee Pages' : 'Netlify');
  }

  function publishHelp(prov){
    if (prov === 'github'){
      return '<b>怎么拿令牌</b>：github.com → 右上头像 → Settings → Developer settings → Personal access tokens (classic) → Generate new token，勾选 <code>repo</code> 权限，生成后复制粘贴到上面。<br>' +
        '仓库不存在会自动建一个公开仓库并打开 Pages，链接形如 <code>用户名.github.io/仓库名/</code>，首次要等 1 分钟左右出现内容。<br>' +
        '<b>注意</b>：国内不少网络打不开 github.com，如果打不开，改用上面的 Gitee。';
    }
    if (prov === 'gitee'){
      return '<b>怎么拿令牌</b>：gitee.com → 右上头像 → 设置 → 安全设置 → 私人令牌 → 生成新令牌，勾选 <code>projects</code> 权限，提交后把令牌复制过来（只显示这一次）。<br>' +
        '仓库不存在会自动建一个<b>公开</b>仓库；第一次发完要去仓库「服务 → Gitee Pages」点一次「启动服务」（需要实名认证），之后同事的链接就是 <code>用户名.gitee.io/仓库名/</code>。<br>' +
        '<b>注意</b>：Gitee 免费版发布后不会自动生效，要回 Gitee 仓库点一次「更新」重新部署（自动部署是付费版功能）。嫌麻烦就改用云主机那一版。';
    }
    return '<b>怎么拿令牌</b>：netlify.com 登录 → 右上头像 → User settings → Applications → Personal access tokens → New access token，复制后粘到上面。<br>' +
      '第一次发布会自动建一个站点，之后就固定用这个站点，同事的链接永远不变。';
  }

  function publishModal(st){
    var prov = st.provider === 'github' ? 'github' : (st.provider === 'gitee' ? 'gitee' : 'netlify');
    var ready = prov === 'gitee' ? !!(st.gitee && st.gitee.tokenSet && st.gitee.repo) : st.ready;
    var body =
      '<div class="plstate">' +
        (ready
          ? '<b>已连接</b> ' + providerName(prov) +
            (st.url ? ' · <a href="' + esc(st.url) + '" target="_blank" rel="noopener">' + esc(st.url) + '</a>' : '') +
            '<div class="plsub">' + (st.lastAt ? ('上次发布 ' + fmtTime(st.lastAt) + ' · ' + esc(st.lastMessage || '')) : '还没发布过，点「立即发布」推一次。') + '</div>'
          : '<b>还没连接托管商</b><div class="plsub">填一次令牌，以后只要点「立即发布」，几十秒后同事的链接就是最新内容。</div>') +
      '</div>' +
      '<div class="field"><label>发布到</label>' +
        '<select id="plProvider">' +
          '<option value="gitee"' + (prov === 'gitee' ? ' selected' : '') + '>Gitee Pages（国内最快，推荐）</option>' +
          '<option value="github"' + (prov === 'github' ? ' selected' : '') + '>GitHub Pages（需要能打开 github.com）</option>' +
          '<option value="netlify"' + (prov === 'netlify' ? ' selected' : '') + '>Netlify（最简单，一个令牌搞定）</option>' +
        '</select></div>' +
      '<div id="plGitee"' + (prov === 'gitee' ? '' : ' style="display:none"') + '>' +
        '<div class="field"><label>Gitee 私人令牌</label><input type="password" id="plTToken" placeholder="' + (st.gitee.tokenSet ? '已保存，留空表示不修改' : '设置 → 安全设置 → 私人令牌') + '"></div>' +
        '<div class="field"><label>仓库名（不存在会自动创建）</label><input type="text" id="plTRepo" value="' + esc(st.gitee.repo || 'report-center') + '" placeholder="report-center"></div>' +
        '<div class="field"><label>分支</label><input type="text" id="plTBranch" value="' + esc(st.gitee.branch || 'master') + '" placeholder="master"></div>' +
      '</div>' +
      '<div id="plNetlify"' + (prov === 'netlify' ? '' : ' style="display:none"') + '>' +
        '<div class="field"><label>Netlify 访问令牌</label><input type="password" id="plNToken" placeholder="' + (st.netlify.tokenSet ? '已保存，留空表示不修改' : '粘贴 Personal access token') + '"></div>' +
        '<div class="field"><label>站点名（可选，留空自动生成）</label><input type="text" id="plNSite" value="' + esc(st.netlify.siteName) + '" placeholder="例如 wuliu-report"></div>' +
      '</div>' +
      '<div id="plGithub"' + (prov === 'github' ? '' : ' style="display:none"') + '>' +
        '<div class="field"><label>GitHub 访问令牌</label><input type="password" id="plGToken" placeholder="' + (st.github.tokenSet ? '已保存，留空表示不修改' : 'ghp_ 开头，需要 repo 权限') + '"></div>' +
        '<div class="field"><label>仓库名（不存在会自动创建）</label><input type="text" id="plGRepo" value="' + esc(st.github.repo) + '" placeholder="report-center"></div>' +
        '<div class="field"><label>分支</label><input type="text" id="plGBranch" value="' + esc(st.github.branch) + '" placeholder="main"></div>' +
      '</div>' +
      '<div class="plhelp" id="plHelp">' + publishHelp(prov) + '</div>' +
      '<div class="plnote" id="plNote"></div>';

    var m = modal({
      title:'一键发布到托管商',
      body: body,
      dismissable: false,
      buttons:[
        { text:'关闭' },
        { text:'验证令牌', keepOpen:true, onClick:function(ctx){
            var note = ctx.body.querySelector('#plNote');
            var provider = ctx.body.querySelector('#plProvider').value;
            var input = ctx.body.querySelector(provider === 'gitee' ? '#plTToken' : (provider === 'github' ? '#plGToken' : '#plNToken'));
            note.className = 'plnote on';
            note.textContent = '正在验证…';
            api('/api/publish/check', { method:'POST', json:{ provider: provider, token: input ? input.value : '' } }).then(function(d){
              note.className = 'plnote on ok';
              note.textContent = '令牌有效，账号：' + d.login + (d.extra ? '（' + d.extra + '）' : '');
            }).catch(function(e){
              note.className = 'plnote on err';
              note.textContent = e.message;
            });
          }},
        { text:'保存配置', keepOpen:true, onClick:function(ctx){
            savePublishConfig(ctx.body, true);
          }},
        { text:'立即发布', cls:'primary', keepOpen:true, onClick:function(ctx){
            var note = ctx.body.querySelector('#plNote');
            note.className = 'plnote on';
            var provNow = ctx.body.querySelector('#plProvider').value;
            note.textContent = provNow === 'gitee'
              ? '正在打包并上传到 Gitee，报告较大时可能要 1～3 分钟，请不要关页面…'
              : '正在打包并上传，第一次可能要 30～60 秒…';
            savePublishConfig(ctx.body, false).then(function(){
              return api('/api/publish', { method:'POST' });
            }).then(function(d){
              note.className = 'plnote on ok';
              var link = d.url ? '<a href="' + esc(d.url) + '" target="_blank" rel="noopener">' + esc(d.url) + '</a>' : '托管商后台';
              var tail = d.provider === 'github'
                ? '<br>GitHub Pages 首次构建约需 1 分钟，稍等再刷新。'
                : d.provider === 'gitee'
                  ? '<br>第一次：去 Gitee 仓库 →「服务」→「Gitee Pages」→ 启动服务（要实名），然后打开上面的链接。<br><b>Gitee 免费版每次发布后还要回 Gitee 点一次「更新」</b>才会生效——这是 Gitee 的限制，不是没传上去。'
                  : '<br>Netlify 大约 20～30 秒后生效，刷新即可。';
              note.innerHTML = '发布成功（' + d.reports + ' 份文件）。同事打开：' + link + tail;
              toast('已发布：' + d.reports + ' 份文件');
            }).catch(function(e){
              note.className = 'plnote on err';
              note.textContent = e.message;
            });
          }},
        { text:'只下载 ZIP', keepOpen:true, onClick:function(ctx){
            var note = ctx.body.querySelector('#plNote');
            note.className = 'plnote on';
            note.textContent = '正在打包…';
            api('/api/export', { method:'POST' }).then(function(){
              note.textContent = 'ZIP 已开始下载，解压后双击 index.html 就能看。';
              var a = document.createElement('a');
              a.href = '/api/export/download';
              document.body.appendChild(a); a.click(); a.remove();
            }).catch(function(e){ note.className = 'plnote on err'; note.textContent = '导出失败：' + e.message; });
          }}
      ]
    });

    var sel = m.body.querySelector('#plProvider');
    sel.onchange = function(){
      var v = sel.value;
      m.body.querySelector('#plGitee').style.display = v === 'gitee' ? '' : 'none';
      m.body.querySelector('#plNetlify').style.display = v === 'netlify' ? '' : 'none';
      m.body.querySelector('#plGithub').style.display = v === 'github' ? '' : 'none';
      m.body.querySelector('#plHelp').innerHTML = publishHelp(v);
    };
  }

  function savePublishConfig(bodyEl, silent){
    var provider = bodyEl.querySelector('#plProvider').value;
    var payload = { provider: provider, netlify:{}, github:{}, gitee:{} };
    var nt = bodyEl.querySelector('#plNToken');
    var ns = bodyEl.querySelector('#plNSite');
    var gt = bodyEl.querySelector('#plGToken');
    var gr = bodyEl.querySelector('#plGRepo');
    var gb = bodyEl.querySelector('#plGBranch');
    var tt = bodyEl.querySelector('#plTToken');
    var tr = bodyEl.querySelector('#plTRepo');
    var tb = bodyEl.querySelector('#plTBranch');
    if (nt) payload.netlify.token = nt.value;
    if (ns) payload.netlify.siteName = ns.value;
    if (gt) payload.github.token = gt.value;
    if (gr) payload.github.repo = gr.value;
    if (gb) payload.github.branch = gb.value;
    if (tt) payload.gitee.token = tt.value;
    if (tr) payload.gitee.repo = tr.value;
    if (tb) payload.gitee.branch = tb.value;
    return api('/api/publish/config', { method:'POST', json: payload }).then(function(){
      if (silent){
        var note = bodyEl.querySelector('#plNote');
        note.className = 'plnote on ok';
        note.textContent = '配置已保存。';
      }
      return true;
    });
  }
/* ---------- 查看页 ---------- */
  function renderViewer(){
    var r = (state.reports || []).filter(function(x){ return x.id === ui.viewId; })[0];
    if (!r){ ui.viewId = null; render(); return; }
    var dl = dlUrl(r);
    var bodyHtml;
    if (r.previewable){
      bodyHtml = '<div class="loading" id="vload">正在加载内容，大文件需要几秒…</div>' +
        '<iframe class="vframe" id="vframe" src="' + fileUrl(r) + '" title="文件内容"></iframe>';
    } else {
      bodyHtml = '<div class="noview">' +
        '<div class="nv-box">' +
          '<div class="nv-ext">' + esc((r.ext || '').replace('.', '').toUpperCase()) + '</div>' +
          '<h3>' + esc(r.fileName || r.title) + '</h3>' +
          '<p>' + esc(r.typeLabel) + ' 文件 · ' + fmtSize(r.size) + ' · v' + r.version + ' · 上传 ' + fmtTime(r.uploadedAt) + '</p>' +
          '<p class="nv-tip">' + esc(r.typeLabel) + ' 这类文件浏览器没法直接预览，下载后用 WPS 或 Office 打开就行。</p>' +
          '<a class="btn primary" href="' + dl + '" style="height:42px;padding:0 22px;margin-top:6px">下载文件</a>' +
        '</div>' +
      '</div>';
    }
    app.innerHTML =
      '<div class="viewer">' +
        '<div class="vbar">' +
          '<button class="btn sm" id="btnBack">← 返回</button>' +
          '<div class="vt"><b>' + esc(r.title) + '</b>' +
            '<i>' + esc(r.projectName) + ' / ' + esc(r.typeLabel) + ' / v' + r.version + ' / ' + fmtSize(r.size) + ' / 上传 ' + fmtTime(r.uploadedAt) + '</i></div>' +
          '<div class="grow"></div>' +
          '<a class="btn sm" href="' + dl + '">下载原文件</a>' +
          (r.previewable ? '<button class="btn sm" id="btnNewWin">新窗口打开</button>' : '') +
        '</div>' +
        bodyHtml +
      '</div>';
    document.getElementById('btnBack').onclick = function(){ history.length > 1 ? history.back() : (location.hash = '#/'); };
    var nw = document.getElementById('btnNewWin');
    if (nw) nw.onclick = function(){
      window.open(fileUrl(r), '_blank');
    };
    var fr = document.getElementById('vframe');
    if (fr) fr.addEventListener('load', function(){
      var l = document.getElementById('vload');
      if (l) l.remove();
    });
  }

  /* ---------- 上传 ---------- */
  function projectOptions(selected){
    return (state.projects || []).map(function(p){
      return '<option value="' + esc(p.id) + '"' + (p.id === selected ? ' selected' : '') + '>' + esc(p.name) + '</option>';
    }).join('');
  }

  function openUpload(opts){
    opts = opts || {};
    if (!(state.projects || []).length){ openNewProject(true); return; }
    var defaultPid = opts.projectId || (ui.projectId !== 'all' ? ui.projectId : state.projects[0].id);
    var m = modal({
      title: opts.replaceOf ? '上传新版本' : '上传文件',
      body:
        (opts.replaceOf ? '<div class="hint" style="margin:0 0 12px">正在替换：<b>' + esc(opts.replaceOf.title) + '</b>（当前 v' + opts.replaceOf.version + ' / ' + fmtSize(opts.replaceOf.size) + '）</div>' : '') +
        '<div class="field"' + (opts.replaceOf ? ' style="display:none"' : '') + '><label>所属项目</label>' +
          '<select id="upProject">' + projectOptions(defaultPid) + '</select></div>' +
        '<div class="field"><label>文件名称</label>' +
          '<input type="text" id="upTitle" value="' + esc(opts.replaceOf ? opts.replaceOf.title : '') + '" placeholder="留空则使用文件名"></div>' +
        '<div class="field"><label>文件（网页报告 / PDF / Word·WPS / Excel·ET / PPT·DPS / 图片 / 文本 / 压缩包，上限 120MB）</label>' +
          '<div class="file"><input type="file" id="upFile" accept="' + ACCEPT + '"></div>' +
          '<div class="hint" id="upHint">选择文件后会自动填入名称。上传成功后，同事打开的查看链接会自动变成新内容。</div></div>' +
        '<div class="prog" id="upProg" style="display:none"><i></i></div>' +
        '<div class="err"></div>',
      buttons: [
        { text:'取消' },
        { text: opts.replaceOf ? '上传并替换' : '上传', cls:'primary', keepOpen:true, onClick: function(ctx){ submitUpload(ctx, opts); } }
      ],
      dismissable: false
    });

    var fileEl = m.body.querySelector('#upFile');
    var titleEl = m.body.querySelector('#upTitle');
    fileEl.addEventListener('change', function(){
      var f = fileEl.files && fileEl.files[0];
      if (!f) return;
      var e = extOfName(f.name);
      if (ALLOWED_EXT.indexOf(e) < 0){
        errBox(m.body, '不支持 ' + (e || '这种') + ' 格式。可上传：网页、PDF、Word/WPS、Excel/ET、PPT/DPS、图片、文本、压缩包');
        fileEl.value = '';
        return;
      }
      if (f.size > 120*1024*1024){ errBox(m.body, '文件超过 120MB，请先压缩或精简后再上传'); fileEl.value = ''; return; }
      errBox(m.body, '');
      m.body.querySelector('#upHint').textContent = f.name + '（' + fmtSize(f.size) + '）';
      if (!titleEl.value.trim() || opts.replaceOf) titleEl.value = f.name.replace(/\.[^.]+$/, '');
    });
  }

  function submitUpload(ctx, opts){
    var body = ctx.body;
    var fileEl = body.querySelector('#upFile');
    var titleEl = body.querySelector('#upTitle');
    var projEl = body.querySelector('#upProject');
    var file = fileEl.files && fileEl.files[0];
    if (!file){ errBox(body, '请先选择报告文件'); return; }
    var title = (titleEl.value || '').trim() || file.name.replace(/\.[^.]+$/, '');
    var projectId = opts.replaceOf ? opts.replaceOf.projectId : projEl.value;
    var replaceId = opts.replaceOf ? opts.replaceOf.id : '';

    if (!replaceId){
      var same = (state.reports || []).filter(function(r){
        return r.projectId === projectId && r.title === title;
      })[0];
      if (same){
        var c = confirm('该项目已有同名报告「' + same.title + '」（v' + same.version + '）。\n继续上传会替换为最新版本，旧文件将被覆盖，查看链接保持不变。\n\n确定替换为新版本吗？');
        if (!c) return;
        replaceId = same.id;
      }
    }

    var prog = body.querySelector('#upProg');
    var bar = prog.querySelector('i');
    prog.style.display = 'block';
    errBox(body, '');

    var url = '/api/reports?projectId=' + encodeURIComponent(projectId) +
              '&title=' + encodeURIComponent(title) +
              '&filename=' + encodeURIComponent(file.name) +
              (replaceId ? '&replaceId=' + encodeURIComponent(replaceId) : '');

    var xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = function(e){
      if (e.lengthComputable) bar.style.width = Math.round(e.loaded / e.total * 100) + '%';
    };
    xhr.onload = function(){
      var d = {};
      try { d = JSON.parse(xhr.responseText); } catch(e){}
      if (xhr.status >= 200 && xhr.status < 300 && d.ok !== false){
        ctx.close();
        toast(replaceId ? '已上传新版本，同事刷新查看链接即可看到最新内容' : '报告已上传，同事刷新查看链接即可看到');
        load().then(function(){ if (ui.projectId === 'all') ui.projectId = projectId; render(); });
      } else {
        prog.style.display = 'none'; bar.style.width = '0';
        errBox(body, d.message || ('上传失败（' + xhr.status + '）'));
      }
    };
    xhr.onerror = function(){
      prog.style.display = 'none';
      errBox(body, '上传中断，请检查网络或文件大小后重试');
    };
    xhr.send(file);
  }

  /* ---------- 项目 ---------- */
  function openNewProject(thenUpload){
    var m = modal({
      title: '新建文件项目',
      body:
        '<div class="field"><label>项目名称</label><input type="text" id="npName" placeholder="例如：双十二专项分析"></div>' +
        '<div class="field"><label>项目说明（选填）</label><textarea id="npDesc" placeholder="这个项目放哪些报告"></textarea></div>' +
        '<div class="err"></div>',
      buttons: [
        { text:'取消' },
        { text:'创建项目', cls:'primary', keepOpen:true, onClick: function(ctx){
          var name = (ctx.body.querySelector('#npName').value || '').trim();
          var desc = (ctx.body.querySelector('#npDesc').value || '').trim();
          if (!name){ errBox(ctx.body, '项目名称不能为空'); return; }
          api('/api/projects', { method:'POST', json:{ name:name, desc:desc } }).then(function(d){
            ctx.close();
            toast('项目「' + d.project.name + '」已创建');
            return load().then(function(){
              ui.projectId = d.project.id; ui.q = ''; render();
              if (thenUpload) openUpload({ projectId: d.project.id });
            });
          }).catch(function(e){ errBox(ctx.body, e.message); });
        } }
      ]
    });
  }

  function openProjectMenu(pid){
    var p = (state.projects || []).filter(function(x){ return x.id === pid; })[0];
    if (!p) return;
    var m = modal({
      title: p.name,
      body: '<div class="hint" style="margin:0 0 12px">该项目下共 ' + p.count + ' 份报告。</div>' +
            '<div style="display:flex;flex-direction:column;gap:8px">' +
            '<button class="btn" id="pmRename" style="justify-content:flex-start">重命名项目 / 修改说明</button>' +
            '<button class="btn danger" id="pmDelete" style="justify-content:flex-start">删除项目</button></div>',
      buttons: [{ text:'关闭' }]
    });
    m.body.querySelector('#pmRename').onclick = function(){ m.close(); openRenameProject(p); };
    m.body.querySelector('#pmDelete').onclick = function(){ m.close(); openDeleteProject(p); };
  }

  function openRenameProject(p){
    var m = modal({
      title: '重命名项目',
      body:
        '<div class="field"><label>项目名称</label><input type="text" id="rpName" value="' + esc(p.name) + '"></div>' +
        '<div class="field"><label>项目说明（选填）</label><textarea id="rpDesc">' + esc(p.desc || '') + '</textarea></div>' +
        '<div class="err"></div>',
      buttons: [
        { text:'取消' },
        { text:'保存', cls:'primary', keepOpen:true, onClick: function(ctx){
          var name = (ctx.body.querySelector('#rpName').value || '').trim();
          var desc = (ctx.body.querySelector('#rpDesc').value || '').trim();
          if (!name){ errBox(ctx.body, '项目名称不能为空'); return; }
          api('/api/projects/' + p.id, { method:'PATCH', json:{ name:name, desc:desc } }).then(function(){
            ctx.close(); toast('已保存'); load();
          }).catch(function(e){ errBox(ctx.body, e.message); });
        } }
      ]
    });
  }

  function openDeleteProject(p){
    var others = (state.projects || []).filter(function(x){ return x.id !== p.id; });
    var needChoice = p.count > 0;
    var body = '<div class="hint" style="margin:0 0 12px">删除后不可恢复。该项目下有 <b>' + p.count + '</b> 份报告。</div>';
    if (needChoice){
      body +=
        '<label class="radio on" id="dmMove"><input type="radio" name="dm" value="move" checked>' +
          '<span><b>先把报告移到别的项目</b><em>报告不丢，移动到目标项目后再删除本项目</em></span></label>' +
        (others.length
          ? '<div class="field" style="margin:0 0 10px 24px"><select id="dmTarget">' +
             others.map(function(o){ return '<option value="' + esc(o.id) + '">' + esc(o.name) + '</option>'; }).join('') +
            '</select></div>'
          : '<div class="hint" style="margin:-4px 0 10px 24px;color:#c0392b">没有其他项目可接收，请先新建一个项目，或选择下面的一并删除。</div>') +
        '<label class="radio" id="dmDel"><input type="radio" name="dm" value="delete">' +
          '<span><b>连同项目内 ' + p.count + ' 份报告一起删除</b><em>报告文件将被永久删除，无法恢复</em></span></label>';
    }
    body += '<div class="err"></div>';

    var m = modal({
      title: '删除项目「' + p.name + '」？',
      body: body,
      buttons: [
        { text:'取消' },
        { text:'确认删除', cls:'danger', keepOpen:true, onClick: function(ctx){
          var mode = 'delete';
          if (needChoice){
            var sel = ctx.body.querySelector('input[name=dm]:checked');
            mode = sel ? sel.value : 'delete';
          }
          var target = '';
          if (mode === 'move'){
            var t = ctx.body.querySelector('#dmTarget');
            if (!t){ errBox(ctx.body, '没有可接收报告的项目，请先在首页新建一个项目'); return; }
            target = t.value;
          }
          var url = '/api/projects/' + p.id + '?mode=' + mode + (target ? '&target=' + encodeURIComponent(target) : '');
          api(url, { method:'DELETE' }).then(function(d){
            ctx.close();
            toast(mode === 'move' ? ('已将 ' + d.moved + ' 份报告移到目标项目，项目已删除') : '项目已删除');
            if (ui.projectId === p.id) ui.projectId = 'all';
            load();
          }).catch(function(e){ errBox(ctx.body, e.message); });
        } }
      ]
    });
    if (needChoice){
      var rMove = m.body.querySelector('#dmMove'), rDel = m.body.querySelector('#dmDel');
      rMove.addEventListener('click', function(){ rMove.classList.add('on'); rDel.classList.remove('on'); });
      rDel.addEventListener('click', function(){ rDel.classList.add('on'); rMove.classList.remove('on'); });
    }
  }

  /* ---------- 报告管理 ---------- */
  function openReportMenu(rid){
    var r = (state.reports || []).filter(function(x){ return x.id === rid; })[0];
    if (!r) return;
    var m = modal({
      title: r.title,
      body: '<div class="hint" style="margin:0 0 12px">' + esc(r.projectName) + ' · v' + r.version + ' · ' + fmtSize(r.size) + '</div>' +
        '<div style="display:flex;flex-direction:column;gap:8px">' +
        '<button class="btn" data-a="rename" style="justify-content:flex-start">重命名</button>' +
        '<button class="btn" data-a="version" style="justify-content:flex-start">上传新版本（替换当前文件）</button>' +
        '<button class="btn" data-a="up" style="justify-content:flex-start">上移</button>' +
        '<button class="btn" data-a="down" style="justify-content:flex-start">下移</button>' +
        '<button class="btn" data-a="movep" style="justify-content:flex-start">移动到其他项目</button>' +
        '<button class="btn danger" data-a="del" style="justify-content:flex-start">删除这份报告</button>' +
        '</div>',
      buttons: [{ text:'关闭' }]
    });
    m.body.addEventListener('click', function(e){
      var b = e.target.closest('[data-a]');
      if (!b) return;
      var a = b.getAttribute('data-a');
      m.close();
      if (a === 'rename') openRenameReport(r);
      if (a === 'version') openUpload({ replaceOf: r, projectId: r.projectId });
      if (a === 'up' || a === 'down'){
        api('/api/reports/' + r.id + '/move', { method:'POST', json:{ dir: a } })
          .then(function(){ load(); }).catch(function(e){ toast(e.message); });
      }
      if (a === 'movep') openMoveReport(r);
      if (a === 'del') openDeleteReport(r);
    });
  }

  function openRenameReport(r){
    var m = modal({
      title: '重命名报告',
      body: '<div class="field"><label>报告名称</label><input type="text" id="rrName" value="' + esc(r.title) + '"></div><div class="err"></div>',
      buttons: [
        { text:'取消' },
        { text:'保存', cls:'primary', keepOpen:true, onClick: function(ctx){
          var name = (ctx.body.querySelector('#rrName').value || '').trim();
          if (!name){ errBox(ctx.body, '报告名称不能为空'); return; }
          api('/api/reports/' + r.id, { method:'PATCH', json:{ title:name } }).then(function(){
            ctx.close(); toast('已保存'); load();
          }).catch(function(e){ errBox(ctx.body, e.message); });
        } }
      ]
    });
  }

  function openMoveReport(r){
    var others = (state.projects || []).filter(function(x){ return x.id !== r.projectId; });
    if (!others.length){ toast('还没有其他项目，可以先去新建一个'); return; }
    var m = modal({
      title: '移动报告',
      body: '<div class="field"><label>目标项目</label><select id="mvSel">' +
        others.map(function(o){ return '<option value="' + esc(o.id) + '">' + esc(o.name) + '</option>'; }).join('') + '</select></div><div class="err"></div>',
      buttons: [
        { text:'取消' },
        { text:'移动', cls:'primary', keepOpen:true, onClick: function(ctx){
          var pid = ctx.body.querySelector('#mvSel').value;
          api('/api/reports/' + r.id, { method:'PATCH', json:{ projectId: pid } }).then(function(){
            ctx.close(); toast('已移动'); load();
          }).catch(function(e){ errBox(ctx.body, e.message); });
        } }
      ]
    });
  }

  function openDeleteReport(r){
    var m = modal({
      title: '删除这份报告？',
      body: '<div class="hint" style="margin:0">「' + esc(r.title) + '」将从列表和磁盘中移除，<b>不可恢复</b>。</div><div class="err"></div>',
      buttons: [
        { text:'取消' },
        { text:'确认删除', cls:'danger', keepOpen:true, onClick: function(ctx){
          api('/api/reports/' + r.id, { method:'DELETE' }).then(function(){
            ctx.close(); toast('已删除'); load();
          }).catch(function(e){ errBox(ctx.body, e.message); });
        } }
      ]
    });
  }

  /* ---------- 路由 ---------- */
  function syncRoute(){
    var h = location.hash || '#/';
    var m = h.match(/^#\/report\/([\w-]+)/);
    ui.viewId = m ? m[1] : null;
  }

  window.addEventListener('hashchange', function(){ syncRoute(); if (state) render(); });

  syncRoute();
  load().then(function(){
    if (MODE === 'admin' && canManage && state.defaultPassword){
      setTimeout(function(){ toast('提示：当前还是默认密码 admin123，建议在 config.json 里改掉'); }, 900);
    }
  }).catch(function(e){
    app.innerHTML = '<div style="padding:60px;text-align:center;color:#c0392b">加载失败：' + esc(e.message) + '</div>';
  });
})();