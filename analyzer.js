/* 活人图鉴 · 证据分析引擎 HR (Huoren Report)
 * 同一套引擎跑三种证据源：
 *   1) 真实使用记录（会话时间戳 / 工具操作 / 发言原文 / 记忆文件）→ analyze()
 *   2) 24 道情境题的真实作答（含作答耗时、回看次数）        → fromAnswers()
 *   3) 用户粘贴的任意文本记录（聊天记录、日记、备忘录）      → analyze(parsePasted())
 * 原则：卡面上除「16 型绰号 / PayTI 对照 / 配对」这三张对照表以外，
 *       标签、金句、叙事、雷达、户口本全部由下面的指标实时算出，不写死。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HR = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DIM_KEYS = ['O', 'C', 'E', 'A', 'N'];
  var DIM_NAMES = { O: '开放性', C: '尽责性', E: '外倾性', A: '宜人性', N: '情绪敏感' };
  var DIM_SHORT = { O: '开放', C: '尽责', E: '外倾', A: '宜人', N: '敏感' };
  var LETTER_OF = { E: 'E/I', O: 'N/S', A: 'F/T', C: 'J/P' };

  /* ---------- 词典：每个词都必须在真实文本里数得出来 ----------
   * 单字词只在「句末语气词」里保留（用标点 lookahead 判定），避免把「别的/特别/天气」数进去。 */
  var LEX = {
    ask: ['吗', '为什么', '怎么', '如何', '能不能', '可不可以', '是否', '多少', '哪', '？', '?', '是不是'],
    diverge: ['如果', '要是', '假设', '或者', '另外', '顺便', '还有', '要不', '换个', '也可以', '以及', '同时', '类似'],
    plan: ['先', '然后', '最后', '第一', '第二', '第三', '清单', '安排', '计划', '步骤', '顺序', '整理', '汇总', '流程'],
    rework: ['不对', '不是', '重来', '再改', '不行', '错了', '换一个', '重新', '不要', '改一下', '优化', '不太行', '有问题'],
    polite: ['谢谢', '麻烦', '辛苦', '请', '帮', '拜托', '不好意思', '感谢'],
    command: ['给我', '去做', '改成', '直接', '立刻', '必须', '我要', '马上', '赶紧', '现在就'],
    emotion: ['焦虑', '崩溃', '难受', '开心', '喜欢', '讨厌', '担心', '兴奋', '无聊', '着急', '生气', '心累', '好烦', '太累', '难受'],
    hedge: ['吧', '呢', '可能', '大概', '也许', '好像', '应该', '差不多', '不一定'],
    exclaim: ['！', '!', '哈', '啊', '呀', '哇', '哦', '嘛'],
    decide: ['就这个', '定了', '确认', '开工', '可以', '行', '就这样', '开始', '继续'],
    consult: ['你觉得', '要不要', '可以吗', '行吗', '好不好', '你看', '是不是', '咱们'],
    praise: ['不错', '棒', '赞', '厉害', '很好', '牛', '挺好'],
    social: ['朋友', '同事', '群里', '大家', '我们', '团队', '客户', '老板', '家人', '同学']
  };
  var PARTICLES = { '吗': 1, '呢': 1, '吧': 1, '啊': 1, '呀': 1, '哇': 1, '哈': 1, '哦': 1, '嘛': 1 };

  /* ---------- 参考区间：把原始计数换算成 0–100 ----------
   * 说明：这是经验参考区间（不是人群常模），卡面上会公开显示，方便你自己判断可信度。
   * scale:'log' 的指标按对数换算（计数型指标增长是乘性的，线性会把大数全部压成 100）。
   * norm = clamp((raw - lo) / (hi - lo)) * 100，50 分左右视为「中等」。 */
  var ANCHORS = {
    night: { lo: 0, hi: 40, unit: '%' },
    streak: { lo: 0, hi: 10, unit: '天', scale: 'log' },
    delegate: { lo: 1, hi: 60, unit: '步/句', scale: 'log' },
    verify: { lo: 0, hi: 300, unit: '次', scale: 'log' },
    produce: { lo: 0, hi: 150, unit: '次', scale: 'log' },
    research: { lo: 0, hi: 60, unit: '次', scale: 'log' },
    toolvar: { lo: 2, hi: 20, unit: '种', scale: 'log' },
    topic: { lo: 1, hi: 20, unit: '个项目', scale: 'log' },
    ask: { lo: 0.1, hi: 1.2, unit: '个/条' },
    diverge: { lo: 0, hi: 0.6, unit: '个/条' },
    ttr: { lo: 0.35, hi: 0.75, unit: '' },
    plan: { lo: 0, hi: 1.0, unit: '个/条' },
    rework: { lo: 0, hi: 0.6, unit: '个/条' },
    polite: { lo: 0, hi: 0.6, unit: '个/条' },
    command: { lo: 0, hi: 0.6, unit: '个/条' },
    consult: { lo: 0, hi: 0.4, unit: '个/条' },
    emotion: { lo: 0, hi: 0.6, unit: '个/条' },
    hedge: { lo: 0, hi: 1.0, unit: '个/条' },
    len: { lo: 8, hi: 80, unit: '字' },
    exclaim: { lo: 0, hi: 1.0, unit: '个/条' },
    social: { lo: 0, hi: 0.8, unit: '个/条' },
    spd: { lo: 0.2, hi: 3, unit: '次/天' },
    notes: { lo: 0, hi: 30, unit: '条', scale: 'log' }
  };

  /* ---------- 基础工具 ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function esc(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function round(v, d) { var p = Math.pow(10, d || 0); return Math.round(v * p) / p; }
  function median(arr) {
    if (!arr.length) return 0;
    var a = arr.slice().sort(function (x, y) { return x - y; });
    var m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }

  var TZ = 8 * 3600 * 1000; // 统一按东八区读时间戳
  function hourOf(ts) { return new Date(ts + TZ).getUTCHours(); }
  function dayOf(ts) {
    var d = new Date(ts + TZ);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  function dowOf(ts) { return new Date(ts + TZ).getUTCDay(); }
  function fmtTs(ts) {
    var d = new Date(ts + TZ);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + ' ' +
      pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
  }
  function fmtDay(ts) { return dayOf(ts); }

  /* 清洗：把 记录中混入的 system-reminder / 摘要 / 通知 / 图片占位全部剥掉，只留人话 */
  function clean(raw) {
    if (!raw) return '';
    var t = String(raw);
    t = t.replace(/<system-reminder[\s\S]*?<\/system-reminder>/g, ' ');
    t = t.replace(/<cb_summary>[\s\S]*?<\/cb_summary>/g, ' ');
    t = t.replace(/<task-notification>[\s\S]*?<\/task-notification>/g, ' ');
    t = t.replace(/<image_local_path>[\s\S]*?<\/image_local_path>/g, ' ');
    t = t.replace(/@image#\S+/g, ' ');
    t = t.replace(/@skill:"[^"]*"/g, ' ');
    t = t.replace(/@scene#\S+/g, ' ');
    t = t.replace(/<\/?user_query>/g, ' ');
    t = t.replace(/<[^>]{1,60}>/g, ' ');
    t = t.replace(/&[a-z]+;/g, ' ');
    return t.replace(/\s+/g, ' ').trim();
  }
  function isSystemOnly(raw) {
    var s = String(raw || '');
    if (/<user_query>/.test(s)) return false;
    return /<task-notification>|<cb_summary>|<system-reminder>/.test(s);
  }

  function countTerm(text, term) {
    if (!term) return 0;
    if (term.length === 1 && PARTICLES[term]) {
      var re = new RegExp(esc(term) + '(?=[，。？！,.?!\\s、；;：:…~～]|$)', 'g');
      return (text.match(re) || []).length;
    }
    var n = 0, i = 0;
    while ((i = text.indexOf(term, i)) !== -1) { n++; i += term.length; }
    return n;
  }
  function lexCount(text, terms) {
    var total = 0, hits = {}, top = null, topN = 0;
    terms.forEach(function (t) {
      var c = countTerm(text, t);
      if (c > 0) { hits[t] = c; total += c; if (c > topN) { topN = c; top = t; } }
    });
    return { n: total, top: top, topN: topN, hits: hits };
  }

  /* 词汇丰富度：CJK 字符二元组去重率 */
  function ttr(text) {
    var chars = text.replace(/[^一-龥A-Za-z0-9]/g, '');
    if (chars.length < 20) return null;
    var seen = {}, total = 0;
    for (var i = 0; i < chars.length - 1; i++) {
      var g = chars.substr(i, 2); seen[g] = 1; total++;
    }
    return Object.keys(seen).length / total;
  }

  function normOf(id, raw) {
    var a = ANCHORS[id];
    if (!a || raw == null) return null;
    var v;
    if (a.scale === 'log') {
      var lo = Math.log(a.lo + 1), hi = Math.log(a.hi + 1);
      v = (Math.log(Math.max(0, raw) + 1) - lo) / (hi - lo) * 100;
    } else {
      v = (raw - a.lo) / (a.hi - a.lo) * 100;
    }
    return Math.round(clamp(v, 0, 100));
  }

  /* ---------- 事实（fact）：一条可核对的证据 ---------- */
  function mkFact(o) {
    o.contrib = o.contrib || [];
    o.q = o.q == null ? 1 : o.q;
    var w = o.w || 0;
    o.contrib.forEach(function (c) { w = Math.max(w, c.w || 1); });
    if (!w) w = 1;
    o.w = w;
    var ext = o.norm == null ? 50 : Math.abs(o.norm - 50) * 2;
    o.strength = Math.round(ext * w * (o.boost || 1) * (0.6 + 0.4 * o.q));
    return o;
  }
  /* ---------- 统计 ---------- */
  function textStats(messages) {
    var all = '', lens = [];
    var counts = {};
    Object.keys(LEX).forEach(function (k) { counts[k] = { n: 0, top: null, topN: 0, hits: {} }; });
    messages.forEach(function (m) {
      var t = m.text || '';
      all += t + '\n';
      lens.push(t.length);
      Object.keys(LEX).forEach(function (k) {
        var r = lexCount(t, LEX[k]);
        counts[k].n += r.n;
        Object.keys(r.hits).forEach(function (w) {
          counts[k].hits[w] = (counts[k].hits[w] || 0) + r.hits[w];
          if (counts[k].hits[w] > counts[k].topN) { counts[k].topN = counts[k].hits[w]; counts[k].top = w; }
        });
      });
    });
    var chars = all.replace(/\s/g, '').length || 1;
    return {
      chars: chars,
      msgs: messages.length,
      avgLen: lens.length ? Math.round(lens.reduce(function (a, b) { return a + b; }, 0) / lens.length) : 0,
      medLen: Math.round(median(lens)),
      maxLen: lens.length ? Math.max.apply(null, lens) : 0,
      ttr: ttr(all),
      counts: counts,
      /* 文本指标统一按「每条发言」计，比按字数更稳（少数几条超长粘贴会稀释按字数的比率） */
      rate: function (k) { return round(counts[k].n / Math.max(1, messages.length), 2); }
    };
  }

  var PRODUCE = { Write: 1, Edit: 1, present_files: 1, show_widget: 1 };
  var INSPECT = { Read: 1, ViewImage: 1 };
  var RESEARCH = { WebSearch: 1, WebFetch: 1, ToolSearch: 1 };

  function actionStats(actions, sessions) {
    var kinds = {}, produce = 0, inspect = 0, research = 0, verify = 0, bash = 0, viewImage = 0, write = 0, edit = 0, skills = 0;
    actions.forEach(function (a) {
      var k = a.kind || 'other';
      kinds[k] = (kinds[k] || 0) + 1;
      if (PRODUCE[k]) produce++;
      if (INSPECT[k]) inspect++;
      if (RESEARCH[k]) research++;
      if (k === 'Bash') {
        bash++;
        if (/截图|screenshot|校验|verify|检查|测试|test|node -e/i.test(a.detail || '')) verify++;
      }
      if (k === 'ViewImage') { viewImage++; verify++; }
      if (k === 'Write') write++;
      if (k === 'Edit') edit++;
      if (k === 'Skill') skills++;
    });
    var proj = {};
    (sessions || []).forEach(function (s) {
      var p = (s.cwd || '').split(/[\\/]/).filter(Boolean).pop();
      if (!p) return;
      var o = proj[p] = proj[p] || { actions: 0, messages: 0 };
      o.actions += s.actions || 0;
      o.messages += s.messages || 0;
    });
    var projNames = Object.keys(proj);
    var light = projNames.filter(function (p) { return proj[p].actions < 3 && proj[p].messages <= 1; });
    var titles = [];
    (sessions || []).forEach(function (s) {
      var t = (s.title || '').trim();
      if (!t || t.length < 4) return;
      if (/^你好|问候|^测试$|^test$/i.test(t)) return;
      if (titles.indexOf(t) < 0) titles.push(t);
    });
    return {
      total: actions.length,
      kinds: kinds,
      variety: Object.keys(kinds).length,
      produce: produce, inspect: inspect, research: research, verify: verify,
      bash: bash, viewImage: viewImage, write: write, edit: edit, skills: skills,
      projects: projNames,
      lightProjects: light,
      titles: titles,
      sessions: (sessions || []).length
    };
  }

  function timeStats(events, sessions) {
    var hours = [], days = {}, weekend = 0, n = 0;
    for (var i = 0; i < 24; i++) hours.push(0);
    events.forEach(function (ts) {
      if (!ts) return;
      var h = hourOf(ts); hours[h]++; n++;
      days[dayOf(ts)] = 1;
      var d = dowOf(ts); if (d === 0 || d === 6) weekend++;
    });
    if (!n) return { n: 0 };
    var peak = 0;
    for (var k = 1; k < 24; k++) if (hours[k] > hours[peak]) peak = k;
    /* 最忙的 3 小时窗口 */
    var bestStart = 0, best = -1;
    for (var s = 0; s < 24; s++) {
      var sum = hours[s] + hours[(s + 1) % 24] + hours[(s + 2) % 24];
      if (sum > best) { best = sum; bestStart = s; }
    }
    var night = 0;
    for (var h2 = 0; h2 <= 5; h2++) night += hours[h2];
    var dayList = Object.keys(days).sort();
    var streak = 0, cur = 0, prev = null;
    dayList.forEach(function (d) {
      var t = Date.parse(d + 'T00:00:00Z');
      if (prev != null && t - prev === 86400000) cur++; else cur = 1;
      if (cur > streak) streak = cur;
      prev = t;
    });
    var spans = (sessions || []).map(function (s) { return s.end && s.start ? (s.end - s.start) / 60000 : 0; }).filter(function (v) { return v > 0; });
    var allTs = events.filter(Boolean);
    var first = allTs.length ? Math.min.apply(null, allTs) : null;
    var last = allTs.length ? Math.max.apply(null, allTs) : null;
    return {
      n: n, hours: hours, peakHour: peak,
      peakWindow: [bestStart, (bestStart + 2) % 24],
      nightPct: Math.round(night / n * 100),
      weekendPct: Math.round(weekend / n * 100),
      activeDays: dayList.length,
      streak: streak,
      first: first, last: last,
      spanDays: first && last ? Math.max(1, Math.round((last - first) / 86400000)) : 0,
      avgSessionMin: spans.length ? Math.round(spans.reduce(function (a, b) { return a + b; }, 0) / spans.length) : 0,
      longestSessionMin: spans.length ? Math.round(Math.max.apply(null, spans)) : 0,
      dayList: dayList
    };
  }

  /* ---------- 从记录里提炼事实 ---------- */
  function buildFacts(rec, T, B, Tm) {
    var facts = [];
    var per = function (k) { return T ? T.rate(k) : null; };
    var cnt = function (k) { return T ? T.counts[k] : null; };
    /* 数据质量系数：样本越少，权重越低（避免 20 条发言就敢下结论） */
    var qText = T ? clamp(T.msgs / 40, 0.3, 1) : 0;
    var qAct = B && B.total ? clamp(B.total / 200, 0.4, 1) : 0;
    var qTime = Tm && Tm.n ? clamp(Tm.n / 200, 0.4, 1) : 0;

    /* —— 时间 —— */
    if (Tm && Tm.n) {
      if (Tm.nightPct >= 8) {
        facts.push(mkFact({
          id: 'night', label: '深夜活跃', raw: Tm.nightPct, unit: '%', norm: normOf('night', Tm.nightPct), q: qTime,
          contrib: [{ dim: 'N', dir: 1, w: 1 }],
          text: '你的记录里有 ' + Tm.nightPct + '% 落在凌晨 0–5 点，最忙的时段是 ' + Tm.peakWindow[0] + ' 点到 ' + ((Tm.peakWindow[1] + 23) % 24 + 1) + ' 点。',
          short: '凌晨 0–5 点占掉你 ' + Tm.nightPct + '% 的操作',
          tag: '#凌晨' + Tm.peakHour + '点还在线',
          quote: '凌晨' + Tm.peakHour + '点，你还在给自己找事做。',
          source: '时间戳'
        }));
      }
      if (Tm.activeDays >= 2) {
        facts.push(mkFact({
          id: 'streak', label: '活跃连续度', raw: Tm.streak, unit: '天', norm: normOf('streak', Tm.streak), q: qTime,
          contrib: [{ dim: 'C', dir: 1, w: 0.8 }],
          text: '从 ' + fmtDay(Tm.first) + ' 到 ' + fmtDay(Tm.last) + '，你活跃了 ' + Tm.activeDays + ' 天，最长连续 ' + Tm.streak + ' 天' + (Tm.longestSessionMin > 0 ? '，单次任务最长 ' + Tm.longestSessionMin + ' 分钟' : '') + '。',
          short: '最长连续活跃 ' + Tm.streak + ' 天',
          tag: '#连续' + Tm.streak + '天在线',
          quote: '你不是忙，你是不肯断。',
          source: '时间戳'
        }));
      }
    }

    /* —— 行为 —— */
    if (B && B.total) {
      var perSession = B.sessions ? Math.round(B.total / B.sessions) : B.total;
      var perMsg = T && T.msgs ? Math.round(B.total / T.msgs) : null;
      if (perMsg) {
        facts.push(mkFact({
          id: 'delegate', label: '委托深度', raw: perMsg, unit: '步/句', norm: normOf('delegate', perMsg), q: qAct,
          contrib: [{ dim: 'C', dir: 1, w: 0.9 }],
          text: B.sessions + ' 次任务里，你平均交代 ' + round(B.total / T.msgs, 1) + ' 句话，就放手让 agent 跑了 ' + perMsg + ' 步；单次任务平均 ' + perSession + ' 步。',
          short: '你交代一句，agent 平均跑 ' + perMsg + ' 步',
          tag: '#交代一句跑' + perMsg + '步',
          quote: '你交代一句，就敢放手让人跑。',
          source: '操作记录'
        }));
      }
      if (B.verify > 0) {
        facts.push(mkFact({
          id: 'verify', label: '自检强度', raw: B.verify, unit: '次', norm: normOf('verify', B.verify), q: qAct,
          contrib: [{ dim: 'C', dir: 1, w: 1 }],
          text: '你看了 ' + B.viewImage + ' 张图、跑了 ' + B.bash + ' 条命令，其中 ' + B.verify + ' 次是在自检或验收（看图 / 截图 / 校验）。',
          short: '你做了 ' + B.verify + ' 次自检或验收',
          tag: '#自检' + B.verify + '次',
          quote: '截图' + B.viewImage + '张，你只信自己看到的。',
          source: '操作记录'
        }));
      }
      if (B.produce > 0) {
        facts.push(mkFact({
          id: 'produce', label: '动手产出', raw: B.produce, unit: '次', norm: normOf('produce', B.produce), q: qAct,
          contrib: [{ dim: 'C', dir: 1, w: 0.7 }],
          text: '你亲手写了 ' + B.write + ' 个文件、改了 ' + B.edit + ' 次、交付 ' + (B.produce - B.write - B.edit) + ' 次，产出型操作一共 ' + B.produce + ' 次。',
          short: '产出型操作 ' + B.produce + ' 次',
          tag: '#亲手写了' + B.write + '个文件',
          quote: '你先做出来，再谈别的。',
          source: '操作记录'
        }));
      }
      if (B.research > 0) {
        facts.push(mkFact({
          id: 'research', label: '查证强度', raw: B.research, unit: '次', norm: normOf('research', B.research), q: qAct,
          contrib: [{ dim: 'O', dir: 1, w: 0.9 }],
          text: '你主动查证 ' + B.research + ' 次（搜索 / 抓网页 / 读文件 / 找工具），动手之前先搞清楚。',
          short: '你查证了 ' + B.research + ' 次',
          tag: '#先查证再动手',
          quote: '你查得比问得多。',
          source: '操作记录'
        }));
      }
      facts.push(mkFact({
        id: 'toolvar', label: '工具广度', raw: B.variety, unit: '种', norm: normOf('toolvar', B.variety), q: qAct,
        contrib: [{ dim: 'O', dir: 1, w: 0.8 }],
        text: '你一共用过 ' + B.variety + ' 种不同的操作方式' + (B.skills ? '，调用过 ' + B.skills + ' 次技能包' : '') + '。',
        short: '你用过 ' + B.variety + ' 种操作方式',
        tag: '#工具箱里' + B.variety + '种家伙',
        quote: B.variety + '种工具，你都上手了。',
        source: '操作记录'
      }));
      if (B.projects.length) {
        var t3 = B.titles.slice(0, 3).join('、');
        var light = B.lightProjects.length ? '（其中 ' + B.lightProjects.length + ' 个只是打个招呼）' : '';
        facts.push(mkFact({
          id: 'topic', label: '主题广度', raw: B.projects.length, unit: '个项目', norm: normOf('topic', B.projects.length), q: qAct,
          contrib: [{ dim: 'O', dir: 1, w: 1 }],
          text: '你横跨 ' + B.projects.length + ' 个项目' + light + '，真正做过的是：' + (t3 || '（没有留下标题）') + '。',
          short: '你横跨 ' + B.projects.length + ' 个项目',
          tag: '#横跨' + B.projects.length + '个项目',
          quote: '你什么都想试一遍。',
          source: '会话标题'
        }));
      }
    }

    /* —— 文本 —— */
    if (T && T.msgs) {
      var c;
      c = cnt('ask');
      if (c.n > 0) {
        facts.push(mkFact({
          id: 'ask', label: '提问密度', raw: per('ask'), unit: '个/条', norm: normOf('ask', per('ask')), q: qText,
          contrib: [{ dim: 'O', dir: 1, w: 0.8 }],
          text: '你 ' + T.msgs + ' 条发言里有 ' + c.n + ' 个问句（平均每条 ' + per('ask') + ' 个），最常问的是「' + c.top + '」。',
          short: '你发了 ' + c.n + ' 个问句',
          tag: '#问句' + c.n + '个',
          quote: '你的问题，比答案多。',
          source: '发言原文'
        }));
      }
      c = cnt('diverge');
      if (c.n > 0) {
        facts.push(mkFact({
          id: 'diverge', label: '发散词', raw: per('diverge'), unit: '个/条', norm: normOf('diverge', per('diverge')), q: qText,
          contrib: [{ dim: 'O', dir: 1, w: 0.8 }],
          text: '「' + c.top + '」这类发散词你说了 ' + c.n + ' 次（平均每条 ' + per('diverge') + ' 个）。',
          short: '「' + c.top + '」这类词你说了 ' + c.n + ' 次',
          tag: '#「' + c.top + '」说了' + c.n + '次',
          quote: '你脑子里永远有第二个方案。',
          source: '发言原文'
        }));
      }
      if (T.ttr != null) {
        facts.push(mkFact({
          id: 'ttr', label: '词汇丰富度', raw: round(T.ttr, 2), unit: '', norm: normOf('ttr', T.ttr), q: qText,
          contrib: [{ dim: 'O', dir: 1, w: 0.5 }],
          text: '你的用词重复率很低：' + Math.round(T.ttr * 100) + '% 的相邻词组不重复。',
          short: '用词不重复率 ' + Math.round(T.ttr * 100) + '%',
          tag: '#用词不重复' + Math.round(T.ttr * 100) + '%',
          quote: '你换着说法说同一件事。',
          source: '发言原文'
        }));
      }
      c = cnt('plan');
      if (c.n > 0) {
        facts.push(mkFact({
          id: 'plan', label: '结构词', raw: per('plan'), unit: '个/条', norm: normOf('plan', per('plan')), q: qText,
          contrib: [{ dim: 'C', dir: 1, w: 0.9 }],
          text: '「' + c.top + '」这类结构词出现 ' + c.n + ' 次（平均每条 ' + per('plan') + ' 个），你习惯先排步骤再动手。',
          short: '结构词出现 ' + c.n + ' 次',
          tag: '#先排步骤再动手',
          quote: '你先排步骤，再动手。',
          source: '发言原文'
        }));
      }
      c = cnt('rework');
      if (c.n > 0) {
        facts.push(mkFact({
          id: 'rework', label: '推翻返工', raw: per('rework'), unit: '个/条', norm: normOf('rework', per('rework')), q: qText,
          contrib: [{ dim: 'C', dir: -1, w: 1 }, { dim: 'N', dir: 1, w: 0.6 }],
          text: '「' + c.top + '」这类推翻词出现 ' + c.n + ' 次（平均每条 ' + per('rework') + ' 个）——你不满意就直说。',
          short: '推翻词出现 ' + c.n + ' 次',
          tag: '#推翻重来' + c.n + '次',
          quote: '推翻' + c.n + '次，你也没嫌烦。',
          source: '发言原文'
        }));
      }
      c = cnt('polite');
      if (c.n > 0) {
        facts.push(mkFact({
          id: 'polite', label: '客气话', raw: per('polite'), unit: '个/条', norm: normOf('polite', per('polite')), q: qText,
          contrib: [{ dim: 'A', dir: 1, w: 1 }],
          text: '「' + c.top + '」这类客气话出现 ' + c.n + ' 次（平均每条 ' + per('polite') + ' 个）。',
          short: '客气话说了 ' + c.n + ' 次',
          tag: '#' + c.top + '说了' + c.n + '次',
          quote: '说了' + c.n + '次' + c.top + '，你其实不用这么客气。',
          source: '发言原文'
        }));
      }
      c = cnt('command');
      if (c.n > 0) {
        facts.push(mkFact({
          id: 'command', label: '硬指令', raw: per('command'), unit: '个/条', norm: normOf('command', per('command')), q: qText,
          contrib: [{ dim: 'A', dir: -1, w: 0.8 }],
          text: '「' + c.top + '」这类硬指令出现 ' + c.n + ' 次（平均每条 ' + per('command') + ' 个），你说话不绕弯。',
          short: '硬指令 ' + c.n + ' 次',
          tag: '#说话不绕弯',
          quote: '你说话，不绕弯。',
          source: '发言原文'
        }));
      }
      c = cnt('consult');
      if (c.n > 0) {
        facts.push(mkFact({
          id: 'consult', label: '商量语气', raw: per('consult'), unit: '个/条', norm: normOf('consult', per('consult')), q: qText,
          contrib: [{ dim: 'A', dir: 1, w: 0.7 }],
          text: '「' + c.top + '」这类商量句出现 ' + c.n + ' 次，你习惯把选择权留给对方。',
          short: '商量句 ' + c.n + ' 次',
          tag: '#习惯商量着来',
          quote: '你总把选择权留给别人。',
          source: '发言原文'
        }));
      }
      c = cnt('emotion');
      if (c.n > 0) {
        facts.push(mkFact({
          id: 'emotion', label: '情绪词', raw: per('emotion'), unit: '个/条', norm: normOf('emotion', per('emotion')), q: qText,
          contrib: [{ dim: 'N', dir: 1, w: 1 }],
          text: '情绪词出现 ' + c.n + ' 次，最常出现的是「' + c.top + '」。',
          short: '情绪词 ' + c.n + ' 次',
          tag: '#情绪词' + c.n + '次',
          quote: '你把情绪写进了需求里。',
          source: '发言原文'
        }));
      }
      c = cnt('hedge');
      if (c.n > 0) {
        facts.push(mkFact({
          id: 'hedge', label: '不确定语气', raw: per('hedge'), unit: '个/条', norm: normOf('hedge', per('hedge')), q: qText,
          contrib: [{ dim: 'N', dir: 1, w: 0.7 }],
          text: '「' + c.top + '」这类留余地的语气词出现 ' + c.n + ' 次。',
          short: '留余地的语气词 ' + c.n + ' 次',
          tag: '#话里留余地',
          quote: '你很少把话说满。',
          source: '发言原文'
        }));
      }
      facts.push(mkFact({
        id: 'len', label: '表达长度', raw: T.medLen, unit: '字', norm: normOf('len', T.medLen), q: qText,
        contrib: [{ dim: 'E', dir: 1, w: 1 }],
        text: '你一条消息中位 ' + T.medLen + ' 字（平均 ' + T.avgLen + ' 字，最长一条 ' + T.maxLen + ' 字）——' + (T.maxLen > T.medLen * 3 ? '你不爱写长，但一写就写全。' : '你说话很省字。'),
        short: '一条消息中位 ' + T.medLen + ' 字',
        tag: '#一条消息' + T.medLen + '字',
        quote: T.maxLen > T.medLen * 3 ? '你说话，信息量不小。' : '你说话，很省字。',
        source: '发言原文'
      }));
      c = cnt('exclaim');
      if (c.n > 0) {
        facts.push(mkFact({
          id: 'exclaim', label: '语气词', raw: per('exclaim'), unit: '个/条', norm: normOf('exclaim', per('exclaim')), q: qText,
          contrib: [{ dim: 'E', dir: 1, w: 0.7 }],
          text: '感叹号和语气词出现 ' + c.n + ' 次（平均每条 ' + per('exclaim') + ' 个）。',
          short: '语气词 ' + c.n + ' 次',
          tag: '#语气词' + c.n + '次',
          quote: '你的句子自带语气。',
          source: '发言原文'
        }));
      }
      c = cnt('social');
      if (c.n > 0) {
        facts.push(mkFact({
          id: 'social', label: '关系词', raw: per('social'), unit: '个/条', norm: normOf('social', per('social')), q: qText,
          contrib: [{ dim: 'E', dir: 1, w: 0.8 }],
          text: '「' + c.top + '」这类关系词出现 ' + c.n + ' 次，你习惯把人放在事情前面。',
          short: '关系词 ' + c.n + ' 次',
          tag: '#句子里有' + c.n + '个「' + c.top + '」',
          quote: '你说话，总带着人。',
          source: '发言原文'
        }));
      }
    }

    /* —— 主动发起频率 —— */
    if (B && B.sessions && Tm && Tm.activeDays) {
      var spd = round(B.sessions / Tm.activeDays, 2);
      facts.push(mkFact({
        id: 'spd', label: '发起频率', raw: spd, unit: '次/天', norm: normOf('spd', spd), q: qTime,
        contrib: [{ dim: 'E', dir: 1, w: 0.6 }],
        text: '活跃的 ' + Tm.activeDays + ' 天里你发起了 ' + B.sessions + ' 次任务，平均每天 ' + spd + ' 次。',
        short: '平均每天发起 ' + spd + ' 次任务',
        tag: '#每天' + spd + '个想法',
        quote: '你每天都有新想法要开工。',
        source: '会话记录'
      }));
    }

    /* —— 记忆 / 笔记 —— */
    if (rec.notes && rec.notes.length) {
      var n = rec.notes.length;
      facts.push(mkFact({
        id: 'notes', label: '留痕习惯', raw: n, unit: '条', norm: normOf('notes', n), q: 0.6,
        contrib: [{ dim: 'C', dir: 1, w: 0.5 }],
        text: '你留下 ' + n + ' 条记忆 / 笔记——你会回头看自己做过什么。',
        short: '你留了 ' + n + ' 条记录',
        tag: '#留了' + n + '条记录',
        quote: '你记得自己做过什么。',
        source: '记忆文件'
      }));
    }

    /* —— 原话证据：只做证据展示，不参与打分 —— */
    (rec.messages || []).filter(function (m) { return m.quoteOk && m.text && m.text.length >= 8 && m.text.length <= 90; })
      .slice(-6).forEach(function (m, i) {
        facts.push(mkFact({
          id: 'voice' + i, label: '原话', raw: m.text.length, unit: '字', norm: 60, q: 1,
          contrib: [],
          text: fmtTs(m.ts) + '，你说过：「' + m.text + '」',
          short: '你说过「' + m.text.slice(0, 14) + '…」',
          tag: null, quote: null,
          source: '发言原文', isVoice: true, boost: 1.15
        }));
      });

    return facts;
  }

  /* ---------- 打分 ---------- */
  function scoreDims(facts, sample) {
    var dims = {};
    DIM_KEYS.forEach(function (k) {
      var sum = 0, wsum = 0, qsum = 0, used = [];
      facts.forEach(function (f) {
        f.contrib.forEach(function (c) {
          if (c.dim !== k) return;
          var v = f.norm == null ? 50 : f.norm;
          var adj = c.dir > 0 ? v : 100 - v;
          var q = f.q == null ? 1 : f.q;
          var w = (c.w || 1) * q;
          sum += adj * w; wsum += w; qsum += w;
          used.push({
            id: f.id, label: f.label, raw: f.raw, unit: f.unit, norm: v,
            dir: c.dir > 0 ? '正向' : '反向', w: c.w || 1, q: round(q, 2), text: f.text
          });
        });
      });
      var raw = wsum ? sum / wsum : null;
      /* 证据不足时向 50 分收缩：宁可说「看不出来」，也不编一个精确的数 */
      var shrink = clamp(qsum / 2.5, 0.35, 1);
      var score = raw == null ? null : Math.round(50 + (raw - 50) * shrink);
      var conf = !wsum ? '无数据' : ((qsum >= 2.2 && used.length >= 3) ? '高' : ((qsum >= 1.1 && used.length >= 2) ? '中' : '低'));
      dims[k] = {
        key: k, name: DIM_NAMES[k], short: DIM_SHORT[k],
        score: score, raw: raw == null ? null : Math.round(raw), shrink: round(shrink, 2),
        level: score == null ? '无数据' : (score >= 60 ? '高' : (score <= 40 ? '低' : '中')),
        conf: conf,
        indicators: used
      };
    });
    return dims;
  }
  /* ---------- 推算：DISC / 九型 / 气质（全部由五维实测算，公式公开） ---------- */
  function derive(dims) {
    var s = function (k) { return dims[k].score == null ? 50 : dims[k].score; };
    var O = s('O'), C = s('C'), E = s('E'), A = s('A'), N = s('N');
    var disc = {
      D: Math.round((C + (100 - A)) / 2),
      I: Math.round((E + A) / 2),
      S: Math.round((A + (100 - N)) / 2),
      C: Math.round((C + (100 - O)) / 2)
    };
    var dOrder = Object.keys(disc).sort(function (a, b) { return disc[b] - disc[a]; });
    var discMain = dOrder[0], discSecond = disc[dOrder[1]] >= 55 ? dOrder[1] : null;

    var temp = (E >= 50 && N < 50) ? '多血质' : (E >= 50 ? '胆汁质' : (N < 50 ? '粘液质' : '抑郁质'));
    var tempRule = '外倾 ' + E + ' / 敏感 ' + N + ' → ' + temp;

    /* 九型：每型给一组条件，实测五维与条件的吻合度即得分 */
    var hi = function (v) { return v; }, lo = function (v) { return 100 - v; };
    var rules = [
      { n: '1号 · 秩序', f: function () { return (hi(C) + lo(O)) / 2; }, why: '尽责高、开放低：守规矩、要标准' },
      { n: '2号 · 照顾', f: function () { return (hi(A) + hi(E)) / 2; }, why: '宜人高、外倾高：先顾人再顾事' },
      { n: '3号 · 目标', f: function () { return (hi(C) + hi(E) + lo(N)) / 3; }, why: '尽责高、外倾高、情绪稳：结果导向' },
      { n: '4号 · 独特', f: function () { return (hi(O) + hi(N) + lo(E)) / 3; }, why: '开放高、敏感高、外倾低：向内、独特' },
      { n: '5号 · 观察', f: function () { return (hi(O) + lo(E) + lo(A)) / 3; }, why: '开放高、外倾低、宜人低：先研究再出手' },
      { n: '6号 · 谨慎', f: function () { return (hi(N) + hi(C)) / 2; }, why: '敏感高、尽责高：先想风险' },
      { n: '7号 · 体验', f: function () { return (hi(O) + hi(E) + lo(C)) / 3; }, why: '开放高、外倾高、尽责低：兴趣驱动' },
      { n: '8号 · 掌控', f: function () { return (hi(E) + lo(A) + hi(C)) / 3; }, why: '外倾高、宜人低、尽责高：直接、扛事' },
      { n: '9号 · 和平', f: function () { return (hi(A) + lo(C) + lo(N)) / 3; }, why: '宜人高、尽责低、情绪稳：不争' }
    ];
    var ennea = rules.map(function (r) { return { n: r.n, score: Math.round(r.f()), why: r.why }; })
      .sort(function (a, b) { return b.score - a.score; });

    return {
      disc: { main: discMain, second: discSecond, scores: disc, label: discMain + (discSecond ? '/' + discSecond : '') },
      temp: { name: temp, rule: tempRule },
      ennea: { main: ennea[0].n, wing: ennea[1].n, score: ennea[0].score, why: ennea[0].why, all: ennea }
    };
  }

  /* ---------- 生成：标签 / 金句 / 两段叙事 ---------- */
  function topFactOfDim(facts, dim, skip) {
    var list = [];
    facts.forEach(function (f) {
      if (f.isVoice) return;
      if (skip && skip.indexOf(f.id) >= 0) return;
      var sc = null;
      if (f.contrib && f.contrib.length) {
        f.contrib.forEach(function (c) {
          if (c.dim !== dim) return;
          var s = Math.abs((f.norm == null ? 50 : f.norm) - 50) * 2 * (c.w || 1) * (f.q == null ? 1 : f.q);
          if (sc == null || s > sc) sc = s;
        });
      } else if (f.dim === dim) {
        sc = Math.abs((f.norm == null ? 50 : f.norm) - 50) * 2 * (f.q == null ? 1 : f.q);
      }
      if (sc != null) list.push({ f: f, sc: sc });
    });
    list.sort(function (a, b) { return b.sc - a.sc; });
    return list.length ? list[0].f : null;
  }
  function pickFacts(facts, n, opts) {
    opts = opts || {};
    var list = facts.filter(function (f) { return f.text && (!opts.noVoice || !f.isVoice); })
      .sort(function (a, b) { return b.strength - a.strength; });
    var out = [], dimCount = {};
    list.forEach(function (f) {
      if (out.length >= n) return;
      var d = f.dim || (f.contrib.length ? f.contrib[0].dim : null);
      if (d && (dimCount[d] || 0) >= (opts.maxPerDim || 2)) return;
      if (d) dimCount[d] = (dimCount[d] || 0) + 1;
      out.push(f);
    });
    return out;
  }

  function genTags(facts) {
    var tags = [], seen = {};
    pickFacts(facts, 6, { noVoice: true }).forEach(function (f) {
      if (!f.tag || tags.length >= 3 || seen[f.tag]) return;
      seen[f.tag] = 1; tags.push(f.tag);
    });
    return tags;
  }

  function genQuote(facts) {
    var f = pickFacts(facts, 1, { noVoice: true })[0];
    return f && f.quote ? f.quote : '还没有你的数据。';
  }

  /* 证据块：优先放原话，再补上叙事里没用过的事实，避免和第一段叙事重复 */
  function genEvidence(facts, usedIds, n) {
    var voices = facts.filter(function (f) { return f.isVoice && f.text; })
      .sort(function (a, b) { return b.strength - a.strength; }).slice(0, 2);
    var rest = facts.filter(function (f) { return f.text && !f.isVoice && usedIds.indexOf(f.id) < 0; })
      .sort(function (a, b) { return b.strength - a.strength; });
    var out = voices.slice();
    var dimCount = {};
    voices.forEach(function (f) { var d = f.dim || 'O'; dimCount[d] = (dimCount[d] || 0) + 1; });
    rest.forEach(function (f) {
      if (out.length >= (n || 4)) return;
      var d = f.dim || (f.contrib.length ? f.contrib[0].dim : null);
      if (d && (dimCount[d] || 0) >= 2) return;
      if (d) dimCount[d] = (dimCount[d] || 0) + 1;
      out.push(f);
    });
    return out;
  }

  var LETTER_INDEX = { E: 0, O: 1, A: 2, C: 3 };

  function genNarrative(facts, dims, typeName, code) {
    var p1facts = pickFacts(facts, 3, { noVoice: true, maxPerDim: 2 });
    var p1 = p1facts.map(function (f) { return f.text; }).join('');
    if (!p1) p1 = '还没有可分析的记录。';

    var sorted = DIM_KEYS.filter(function (k) { return dims[k].score != null; })
      .sort(function (a, b) { return dims[b].score - dims[a].score; });
    var p2 = '';
    if (sorted.length >= 2) {
      var top = sorted[0], low = sorted[sorted.length - 1];
      var tf = topFactOfDim(facts, top), lf = topFactOfDim(facts, low);
      var decisive = null, bestGap = -1;
      ['E', 'O', 'A', 'C'].forEach(function (k) {
        var gap = Math.abs(dims[k].score - 50);
        if (gap > bestGap) { bestGap = gap; decisive = k; }
      });
      var used = [];
      if (tf) used.push(tf.id);
      if (lf) used.push(lf.id);
      var df = topFactOfDim(facts, decisive, used) || topFactOfDim(facts, decisive);
      var letter = code && code.charAt(LETTER_INDEX[decisive]) ? code.charAt(LETTER_INDEX[decisive]) : '';
      p2 = dims[top].name + ' ' + dims[top].score + ' 分最高——' + (tf ? tf.short : '数据不足') + '；'
        + dims[low].name + ' ' + dims[low].score + ' 分最低——' + (lf ? lf.short : '数据不足') + '。'
        + '决定你被叫作「' + typeName + '」的是 ' + LETTER_OF[decisive] + ' 里的 ' + letter + '：' + (df ? df.short : '数据不足') + '。';
    } else {
      p2 = '数据还不够拼出一个你。';
    }
    return { p1: p1, p2: p2, used: p1facts.map(function (f) { return f.id; }) };
  }
  /* ---------- 主入口 1：真实记录 ---------- */
  function analyze(rec, opts) {
    opts = opts || {};
    var messages = (rec.messages || []).filter(function (m) { return m.text && m.text.trim(); });
    var actions = rec.actions || [];
    var sessions = rec.sessions || [];
    var T = messages.length ? textStats(messages) : null;
    var B = actions.length ? actionStats(actions, sessions) : (sessions.length ? actionStats([], sessions) : null);
    var events = [];
    messages.forEach(function (m) { if (m.ts) events.push(m.ts); });
    actions.forEach(function (a) { if (a.ts) events.push(a.ts); });
    var Tm = timeStats(events, sessions);

    var facts = buildFacts(rec, T, B, Tm);
    var sample = clamp((messages.length / 20) * 0.5 + (actions.length / 100) * 0.5, 0, 1);
    if (!messages.length && !actions.length) sample = 0;
    var dims = scoreDims(facts, sample);

    var code = '';
    code += dims.E.score == null ? '?' : (dims.E.score >= 50 ? 'E' : 'I');
    code += dims.O.score == null ? '?' : (dims.O.score >= 50 ? 'N' : 'S');
    code += dims.A.score == null ? '?' : (dims.A.score >= 50 ? 'F' : 'T');
    code += dims.C.score == null ? '?' : (dims.C.score >= 50 ? 'J' : 'P');
    var mood = dims.N.score == null ? '?' : (dims.N.score >= 50 ? '敏' : '稳');

    var typeName = opts.typeName ? opts.typeName(code) : code;
    var nar = genNarrative(facts, dims, typeName, code);
    var narrative = [nar.p1, nar.p2];
    var evidence = genEvidence(facts, nar.used, 4);

    return {
      kind: opts.kind || 'local',
      code: code, mood: mood,
      dims: dims,
      radar: DIM_KEYS.map(function (k) { return dims[k].score == null ? 50 : dims[k].score; }),
      derived: derive(dims),
      tags: genTags(facts),
      quote: genQuote(facts),
      narrative: narrative,
      evidence: evidence.map(function (f) { return { text: f.text, source: f.source, label: f.label }; }),
      facts: facts.slice().sort(function (a, b) { return b.strength - a.strength; }),
      meta: {
        messages: messages.length, actions: actions.length, sessions: sessions.length,
        notes: (rec.notes || []).length,
        chars: T ? T.chars : 0,
        activeDays: Tm.n ? Tm.activeDays : 0, streak: Tm.n ? Tm.streak : 0,
        spanDays: Tm.n ? Tm.spanDays : 0,
        first: Tm.first, last: Tm.last,
        peakHour: Tm.n ? Tm.peakHour : null,
        nightPct: Tm.n ? Tm.nightPct : null,
        weekendPct: Tm.n ? Tm.weekendPct : null,
        sample: round(sample, 2),
        confidence: sample >= 0.75 ? '高' : (sample >= 0.4 ? '中' : '低'),
        sources: rec.sources || []
      }
    };
  }

  /* ---------- 主入口 2：24 题作答（同样由证据生成） ---------- */
  var DIM_OF = { EI: 'E', SN: 'O', TF: 'A', JP: 'C', ST: 'N' };
  function fromAnswers(ans, opts) {
    opts = opts || {};
    var DIMS = opts.dims || [];
    var QUESTIONS = opts.questions || [];
    var facts = [];
    var pcts = {}, answered = {};
    DIMS.forEach(function (d) {
      var qs = QUESTIONS.map(function (q, i) { return { q: q, a: ans[i] }; }).filter(function (x) { return x.q.dim === d.key && x.a; });
      answered[d.key] = qs.length;
      var score = 0, max = 0, ext = 0, same = true, firstSign = null;
      qs.forEach(function (x) {
        score += x.a.v; max += 2;
        if (Math.abs(x.a.v) === 2) ext++;
        var sg = x.a.v > 0 ? 1 : -1;
        if (firstSign == null) firstSign = sg; else if (sg !== firstSign) same = false;
      });
      var pct = max ? Math.round(score / max * 50 + 50) : 50;
      pcts[d.key] = pct;
      if (!qs.length) return;
      var name = d.name;
      var flip = 0;
      qs.forEach(function (x) { if ((x.a.v > 0 ? 1 : -1) !== firstSign) flip++; });
      facts.push(mkFact({
        id: 'ext_' + d.key, label: name + '·极端选择', raw: ext, unit: '次', norm: clamp(pct, 0, 100), dim: DIM_OF[d.key],
        contrib: [],
        text: same
          ? '「' + name + '」' + qs.length + ' 题你全押同一头，其中 ' + ext + ' 次直接选了最极端的选项。'
          : '「' + name + '」' + qs.length + ' 题里有 ' + flip + ' 题选了另一头——这一项你自己也在摇摆。',
        short: same ? '「' + name + '」全押同一头' : '「' + name + '」有 ' + flip + ' 题在摇摆',
        tag: same ? '#' + name + '不犹豫' : '#' + name + '在摇摆',
        quote: same ? '在「' + name + '」上，你一点没犹豫。' : '「' + name + '」这一项，你也没想清楚。',
        source: '24 题作答', boost: 0.7
      }));
      var pick = qs.filter(function (x) { return Math.abs(x.a.v) === 2; })[Math.floor(ext / 2)] || qs[0];
      facts.push(mkFact({
        id: 'pick_' + d.key, label: name + '·原话', raw: pick.a.t.length, unit: '字', norm: 70, dim: DIM_OF[d.key],
        contrib: [],
        text: '那道「' + pick.q.text + '」，你选了：「' + pick.a.t + '」',
        short: '你选了「' + pick.a.t.slice(0, 12) + '…」',
        tag: null, quote: null,
        source: '24 题作答', isVoice: true, boost: 1.1
      }));
    });

    /* 跨维事实：极差、答题速度、回看 */
    var vals = DIMS.map(function (d) { return { k: d.key, name: d.name, v: pcts[d.key] }; })
      .sort(function (a, b) { return b.v - a.v; });
    if (vals.length >= 2) {
      var gap = vals[0].v - vals[vals.length - 1].v;
      facts.push(mkFact({
        id: 'spread', label: '五维极差', raw: gap, unit: '分', norm: clamp(gap, 0, 100),
        contrib: [],
        text: '你五维里最尖的是「' + vals[0].name + '」' + vals[0].v + ' 分，最平的是「' + vals[vals.length - 1].name + '」' + vals[vals.length - 1].v + ' 分，差了 ' + gap + ' 分。',
        short: '五维极差 ' + gap + ' 分',
        tag: '#五维极差' + gap + '分',
        quote: gap >= 40 ? '你的性格棱角分明。' : '你把自己活成了一条中间线。',
        source: '24 题作答', boost: 1.5
      }));
    }
    if (opts.timing && opts.timing.length) {
      var t = opts.timing.filter(function (x) { return x > 0; });
      if (t.length) {
        var avg = Math.max(1, Math.round(t.reduce(function (a, b) { return a + b; }, 0) / t.length / 1000));
        var fastest = Math.max(1, Math.round(Math.min.apply(null, t) / 1000));
        facts.push(mkFact({
          id: 'pace', label: '作答速度', raw: avg, unit: '秒/题', norm: clamp(100 - avg * 4, 0, 100),
          contrib: [],
          text: '你平均 ' + avg + ' 秒答一题，最快的一题只用了 ' + fastest + ' 秒。',
          short: '平均 ' + avg + ' 秒一题',
          tag: '#' + avg + '秒一题',
          quote: avg <= 6 ? '你答题比翻页还快。' : '你每题都想了一下。',
          source: '作答计时', boost: 1.6
        }));
      }
    }
    if (opts.backtracks) {
      facts.push(mkFact({
        id: 'back', label: '回看次数', raw: opts.backtracks, unit: '次', norm: clamp(opts.backtracks * 20, 0, 100),
        contrib: [],
        text: '你回看了 ' + opts.backtracks + ' 次题目' + (opts.backtracks ? '，改过主意。' : '，一次过。'),
        short: '回看 ' + opts.backtracks + ' 次',
        tag: opts.backtracks ? '#回看' + opts.backtracks + '次' : '#一次过不回头',
        quote: opts.backtracks ? '你会回头改答案。' : '你选了就不回头。',
        source: '作答行为', boost: 1.4
      }));
    }

    var code = '';
    code += pcts.EI >= 50 ? 'E' : 'I';
    code += pcts.SN >= 50 ? 'N' : 'S';
    code += pcts.TF >= 50 ? 'T' : 'F';
    code += pcts.JP >= 50 ? 'J' : 'P';

    var dims = {};
    var map = { O: pcts.SN, C: pcts.JP, E: pcts.EI, A: 100 - pcts.TF, N: pcts.ST };
    var srcDim = { O: 'SN', C: 'JP', E: 'EI', A: 'TF', N: 'ST' };
    DIM_KEYS.forEach(function (k) {
      var sc = map[k];
      dims[k] = {
        key: k, name: DIM_NAMES[k], short: DIM_SHORT[k], score: sc,
        level: sc >= 66 ? '高' : (sc <= 34 ? '低' : '中'),
        conf: answered[srcDim[k]] >= 5 ? '中' : '低',
        indicators: [{
          id: 'q_' + srcDim[k], label: '24 题实测', raw: sc, unit: '分', norm: sc, dir: '正向', w: 1,
          text: '「' + (DIMS.filter(function (d) { return d.key === srcDim[k]; })[0] || { name: srcDim[k] }).name + '」' + answered[srcDim[k]] + ' 题实测换算 ' + sc + ' 分'
        }]
      };
    });

    var typeName = opts.typeName ? opts.typeName(code) : code;
    var nar = genNarrative(facts, dims, typeName, code);
    var p1 = nar.p1;

    return {
      kind: 'answers',
      code: code, mood: pcts.ST >= 50 ? '敏' : '稳',
      dims: dims, pcts: pcts,
      radar: DIM_KEYS.map(function (k) { return dims[k].score; }),
      derived: derive(dims),
      tags: genTags(facts),
      quote: genQuote(facts),
      narrative: [p1, nar.p2],
      evidence: genEvidence(facts, nar.used, 4).map(function (f) { return { text: f.text, source: f.source, label: f.label }; }),
      facts: facts.slice().sort(function (a, b) { return b.strength - a.strength; }),
      meta: {
        messages: 0, actions: 0, sessions: 0, notes: 0, chars: 0,
        activeDays: 1, streak: 1, spanDays: 1, first: null, last: null,
        peakHour: null, nightPct: null, weekendPct: null,
        sample: round(answeredCount(answered) / 24, 2),
        confidence: answeredCount(answered) >= 20 ? '中' : '低',
        sources: ['24 道情境题作答', '作答计时']
      }
    };
  }
  function answeredCount(o) { var n = 0; Object.keys(o).forEach(function (k) { n += o[k]; }); return n; }

  /* ---------- 主入口 3：粘贴文本 ---------- */
  function parsePasted(text) {
    var t = String(text || '').trim();
    if (!t) return { messages: [], notes: [], sources: [] };
    if (t[0] === '{' || t[0] === '[') {
      try {
        var j = JSON.parse(t);
        var arr = Array.isArray(j) ? j : (j.messages || j.records || []);
        return {
          messages: arr.map(function (x) {
            return { ts: x.ts || (x.time ? Date.parse(x.time) : null), text: clean(x.text || x.content || ''), quoteOk: true };
          }).filter(function (m) { return m.text; }),
          actions: (j.actions || []).map(function (a) { return { ts: a.ts, kind: a.kind || a.name || 'other', detail: a.detail || '' }; }),
          sessions: j.sessions || [],
          notes: (j.notes || []).map(function (n) { return { text: clean(n.text || n) }; }),
          sources: ['粘贴的 JSON 记录']
        };
      } catch (e) { /* 落到文本解析 */ }
    }
    var lines = t.split(/\r?\n/);
    var messages = [], notes = [];
    var re = /^[\[【(]?(\d{4}[-/]\d{1,2}[-/]\d{1,2})?[ T]?(\d{1,2}:\d{2})?[\]】)]?\s*(.+)$/;
    lines.forEach(function (raw) {
      var line = raw.trim();
      if (!line) return;
      var ts = null, body = line;
      var m = line.match(re);
      if (m && (m[1] || m[2])) {
        var d = m[1] ? m[1].replace(/\//g, '-') : dayOf(Date.now());
        var tm = m[2] || '12:00';
        var parsed = Date.parse(d + 'T' + tm + ':00+08:00');
        if (!isNaN(parsed)) ts = parsed;
        body = m[3];
      }
      body = clean(body.replace(/^[-*·]\s*/, ''));
      if (!body) return;
      if (/^[-*·]/.test(line)) notes.push({ text: body });
      else messages.push({ ts: ts, text: body, quoteOk: true });
    });
    return { messages: messages, notes: notes, actions: [], sessions: [], sources: ['粘贴的文本记录'] };
  }

  return {
    analyze: analyze, fromAnswers: fromAnswers, parsePasted: parsePasted,
    clean: clean, isSystemOnly: isSystemOnly, fmtTs: fmtTs,
    DIM_KEYS: DIM_KEYS, DIM_NAMES: DIM_NAMES, DIM_SHORT: DIM_SHORT,
    LEX: LEX, ANCHORS: ANCHORS, version: '2.0'
  };
});
