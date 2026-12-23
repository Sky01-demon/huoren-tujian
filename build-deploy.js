/* 打包线上部署版：node build-deploy.js
 *   dist/index.html    注入访问统计脚本
 *   dist/analyzer.js   分析引擎（原样）
 *   dist/evidence.js   三份「虚构演示样本」，不含任何真实记录
 * 本地版（index.html + 真实 evidence.js）不受影响。
 */
const fs = require('fs');
const path = require('path');
const HR = require('./analyzer.js');

const DIR = __dirname;
const OUT = path.join(DIR, 'dist');

/* ---------- 固定种子，保证每次生成同一份演示数据 ---------- */
function rng(seed) {
  var s = seed % 2147483647; if (s <= 0) s += 2147483646;
  return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}
function pick(r, arr) { return arr[Math.floor(r() * arr.length) % arr.length]; }
function weighted(r, pairs) {
  var total = 0; pairs.forEach(function (p) { total += p[1]; });
  var x = r() * total;
  for (var i = 0; i < pairs.length; i++) { x -= pairs[i][1]; if (x <= 0) return pairs[i][0]; }
  return pairs[pairs.length - 1][0];
}
var DAY = 86400000;
var START = Date.parse('2026-11-02T00:00:00+08:00');
var SPAN = 48;

/* 活跃日：几段连续 + 中间断开，避免出现「连续 48 天在线」这种假数据 */
function dayList(r, n) {
  var seen = {}, out = [], d = 0;
  while (out.length < n && d < SPAN) {
    var run = 1 + Math.floor(r() * 3);
    for (var i = 0; i < run && out.length < n && d < SPAN; i++, d++) {
      if (!seen[d]) { seen[d] = 1; out.push(d); }
    }
    d += 1 + Math.floor(r() * 3);
  }
  return out.sort(function (a, b) { return a - b; });
}

function makeTs(r, hours, days) {
  var day = pick(r, days);
  var h = weighted(r, hours);
  var m = Math.floor(r() * 60);
  return START + day * DAY + h * 3600000 + m * 60000;
}

/* ---------- 三份虚构样本 ---------- */
var PERSONAS = [
  {
    id: 'night', seed: 20261102,
    name: '演示样本 A · 夜航写手',
    desc: '虚构人物：习惯凌晨干活、反复自检、话少人狠',
    hours: [[0, 9], [1, 8], [2, 6], [23, 7], [14, 3], [15, 2], [10, 1], [20, 2]],
    activeDays: 22,
    msgs: [
      '先把这个跑通，然后再说别的', '为什么这里会报错？', '不对，重来一遍', '先列个清单，我看看',
      '这个能不能直接导出？', '算了，我自己改一下', '截图我看一下', '步骤先写出来',
      '怎么又卡住了', '重新跑一次', '先做第一版，然后汇总', '这个数据有问题',
      '不用管那个，先把主线做完', '再检查一遍', '好，就这样', '先看结构，再动手',
      '这里逻辑不对，重新想', '把结果整理成一张表', '为什么它慢？', '先跑通再优化',
      '这个方案不行，换一个', '按步骤来，一步一步', '有没有更省事的办法？', '最后汇总一下',
      '我先自己试试', '这个文件在哪？', '不对，路径错了', '再来一次',
      '先别动那个', '把它拆成三步', '检查一下有没有漏', '这个能自动化吗？',
      '先做核心的', '嗯，继续', '为什么会重复？', '重新对一遍数据',
      '先写个草稿', '这个不用改', '顺序反了', '再确认一次'
    ],
    kinds: [['Bash', 12], ['Read', 6], ['ViewImage', 5], ['Write', 3], ['Edit', 5], ['WebSearch', 2], ['ToolSearch', 1]],
    bashDetails: ['node -e 校验脚本', '运行测试', '截图检查', 'ls 目录', 'git status', 'node 校验数据', '截图看看效果'],
    nActions: 240, nMsgs: 42,
    projects: ['周报自动化', '读书笔记整理', '旅行预算表', '播客剪辑脚本', '家庭相册归档', '年度总结', '搬家清单', '菜谱小程序'],
    notes: ['周报模板放在 docs/weekly.md', '相册按年份分文件夹', '搬家清单先订搬家公司', '播客每两周一期', '年度总结要写三件事', '预算表每月更新一次']
  },
  {
    id: 'host', seed: 20261103,
    name: '演示样本 B · 社群主理人',
    desc: '虚构人物：白天在线、客气话多、张罗所有人',
    hours: [[10, 6], [11, 5], [14, 6], [15, 5], [16, 4], [19, 4], [20, 4], [21, 3], [9, 2]],
    activeDays: 20,
    msgs: [
      '谢谢你，麻烦再帮我看看这一段，我怕明天客户一眼就看出问题，到时候大家都要跟着返工',
      '大家觉得这个版本怎么样？我想先在群里听一圈意见，然后我们再一起定下来',
      '咱们周五之前能出吗？如果来不及的话，我可以先把框架发出去顶一下',
      '同事说这个颜色不太行，你觉得呢？要不要换一个更亮一点的，我这边马上改',
      '辛苦啦！先休息一下，剩下的明天再说也行，身体最重要了',
      '朋友们都在问什么时候发，我统一回复一下好不好，免得大家一个个来问我',
      '要不要先在群里同步一下？大家心里有个数，后面配合起来也顺一点',
      '好呀，那我就这么安排，麻烦你把时间发我一下，我好同步给所有人',
      '客户明天要看，麻烦优先处理这一段，真的谢谢你，我知道这周大家都挺忙的',
      '太棒了！谢谢大家，今天真的辛苦各位了，我们明天接着把剩下的收尾',
      '老板说预算可以再商量，你觉得我们报多少合适？我怕报高了人家直接不接',
      '团队里有人想加一个环节，我觉得可以，要不要再确认一下其他人的时间',
      '麻烦帮我把名单整理一下，我这边同步给志愿者，然后最后一步我们再对一遍',
      '好的，我们一起对一下，看看还有没有漏的人，漏了就麻烦了',
      '家里人让我早点睡，哈哈，但我还是想把这件事收个尾，不然心里不踏实',
      '这个活动大家都很期待！我们要不要提前发个预热，让朋友们先转发一下',
      '可以先发群里征求意见，看看大家怎么说，然后我汇总一下再定最终方案',
      '谢谢你这么快！我这边马上安排下去，大家今天真的帮了大忙',
      '同学那边我来联系，你不用管了，你手头上那摊事已经够多了',
      '大家辛苦了，今天先到这儿，明天我们继续，剩下的细节我们再对一遍',
      '要不要给每个人发个提醒？怕有人忘了时间，临时放鸽子就不好看了',
      '我觉得挺有意思的，同事们应该也会喜欢，我们可以先小范围试一次',
      '麻烦再确认一下人数，我好订场地，定多了浪费，定少了坐不下',
      '哈哈，太好了，那我就放心了，我先把清单整理出来然后发群里',
      '老板也在群里看着呢，我们说话稍微注意一点，别什么都往群里丢',
      '同事们觉得这个方案挺靠谱的，可以推进，那我就按这个步骤来了',
      '我们明天再对一遍，把细节都过一下，然后最后再汇总一份给客户',
      '谢谢你的耐心！我知道这个改起来挺麻烦的，改完我请你喝咖啡',
      '朋友们已经在催了，我们要不要先发个预告，顺便把报名表也放出去',
      '你看这样写行吗？如果不行我再改一版，改到大家觉得没问题为止',
      '群里有人问还有名额吗，我统一回复一下，顺便把候补名单也整理出来',
      '辛苦各位，先吃饭，工作的事下午再说，饿着肚子效率也不高',
      '我觉得可以再加一场，大家觉得呢？如果加的话我就去重新订场地',
      '好的，那就这么定，麻烦把时间发我一下，我好同步给所有志愿者',
      '大家早呀！今天我们先把昨天没做完的收个尾，然后开始准备下周的场次',
      '客户说想再改一版，麻烦大家再辛苦一下，改完这一版我们就可以收工了',
      '要不要顺便做个回顾？大家应该也想看看照片，我这边可以整理成一篇',
      '谢谢你，帮大忙了！下次请你喝咖啡，这次真的全靠你盯着',
      '我们一起加油，这次一定能做成，朋友们都看着呢',
      '朋友们太热情了，报名人数已经超了，我们要不要考虑加一场',
      '麻烦把这份清单再过一遍，我怕有重复的名字，重复了到时候很尴尬',
      '同事们都在问复盘什么时候出，我先把照片整理好，然后发群里给大家看'
    ],
    kinds: [['Write', 6], ['Edit', 5], ['Bash', 4], ['Read', 4]],
    bashDetails: ['ls 文件', '整理名单', '导出表格'],
    nActions: 130, nMsgs: 42, spp: 3,
    projects: ['社群活动排期', '嘉宾邀请函', '报名表整理'],
    notes: ['活动每两周一次', '嘉宾要提前两周确认', '报名表在飞书', '志愿者手册记得更新']
  },
  {
    id: 'free', seed: 20261104,
    name: '演示样本 C · 随性自由职业',
    desc: '虚构人物：想到哪做到哪、点子多、爱推翻重来',
    hours: [[11, 3], [13, 4], [16, 4], [17, 3], [21, 4], [22, 4], [23, 3], [2, 2], [9, 2], [15, 3]],
    activeDays: 18,
    msgs: [
      '如果换成另一种做法呢？我想试试更野一点的方案，不行就推翻重来',
      '这个不太行，要不重新来一版，我觉得方向从一开始就是错的',
      '我突然想到一个更好的方向，你要不要听听？可能有点绕',
      '有点焦虑，怕做不完，可能吧，我再想想，不一定现在就定',
      '算了，放着吧，说不定后面用得上，现在做也是白做',
      '另外能不能顺便把那个也做了？反正都在弄，一起弄完算了',
      '啊，灵感来了！我先去画两笔，回头再跟你说这个事',
      '要不要试试更野一点的方案？如果失败了那就当玩一次',
      '今天状态不太行，有点烦，玩一会儿再说吧',
      '为什么一定要这么做？我想换个思路，从头再推一遍',
      '这个改一下可能会更好，你觉得呢？不行的话我再改回来',
      '如果失败了会怎么样？大不了重新来，反正也不是第一次了',
      '还有别的可能吗？我想多试几个方向，一个一个试过去',
      '不太行，再改改，可能还需要一点时间，别催我',
      '顺便把配色也换了吧，统一一下感觉会更好，不好看再换回来',
      '有点兴奋，这个方向我还没试过！说不定能做成一个系列',
      '可能吧，我再想想，不一定现在就定，说不定明天又变了',
      '重新来一版吧，这次我想换个完全不同的做法，试试看',
      '如果时间够的话都想做，可惜只有一双手，只能挑一个先做',
      '哈哈，随便试试，不行就推翻重来，反正也不花什么成本',
      '这个我不太确定，要不要做个小的试试？试错了也不心疼',
      '要不要再加点东西？比如一个彩蛋，加了可能更好玩',
      '算了，重来，反正也不是第一次了，推翻的感觉还挺爽的',
      '突然觉得不好玩了，要不要换个项目？可能歇两天就好了',
      '如果换成白天做呢？晚上效率好像不太行，可能是太晚了',
      '另外那个项目也顺便看看，说不定能串起来，一起做更有意思',
      '有点担心做不好，但做了再说吧，想太多就动不了了',
      '玩一会儿，等灵感回来再动手，硬坐着也写不出来',
      '你说呢？我有点拿不准，可能需要再试一次才知道',
      '这个方向我更喜欢，可以再往前推一步，不行再退回来',
      '再改一次看看，如果还不行就换思路，别死磕这一条路',
      '如果能自动生成就好了，省得手动改，改来改去也烦',
      '不对，不是这个意思，我重新说一遍，刚才那版作废',
      '还有还有，另一个想法：把它做成一个系列，一次做三个',
      '好累啊，今天就到这儿吧，明天再说，说不定明天有新想法',
      '这个要不要再大胆一点？反正现在这样也不太行'
    ],
    kinds: [['WebSearch', 4], ['Write', 5], ['Edit', 6], ['Bash', 3], ['ToolSearch', 2], ['show_widget', 2], ['Read', 2]],
    bashDetails: ['node 跑一下', '截图看看', 'ls'],
    nActions: 110, nMsgs: 36,
    projects: ['灵感碎片', '独立站改版', '插画练习', '播客选题', '猫粮测评', '游戏策划案', '周末市集', '二手书摊'],
    notes: ['灵感随时记', '独立站先做首页', '插画每天练一张', '猫粮换个牌子试试']
  }
];

function build(p) {
  var r = rng(p.seed);
  var days = dayList(r, p.activeDays);
  var spp = p.spp || 1;
  var total = p.projects.length * spp;
  var perSession = p.nActions / total, perMsg = p.nMsgs / total;
  var sessions = [], messages = [], actions = [];
  var msgIdx = 0;

  p.projects.forEach(function (name, i) {
    for (var s = 0; s < spp; s++) {
      var sid = p.id + '-' + i + '-' + s;
      var nA = Math.max(3, Math.round(perSession * (0.6 + r() * 0.8)));
      var nM = Math.max(1, Math.round(perMsg * (0.5 + r())));
      var start = makeTs(r, p.hours, days);
      var end = start + Math.round((20 + r() * 90) * 60000);
      sessions.push({
        id: sid, cwd: '/demo/' + name, title: name,
        actions: nA, messages: nM, start: start, end: end
      });
      for (var k = 0; k < nM; k++) {
        var text = p.msgs[msgIdx % p.msgs.length]; msgIdx++;
        messages.push({ ts: makeTs(r, p.hours, days), text: text, quoteOk: true, session: sid });
      }
      for (var a = 0; a < nA; a++) {
        var kind = weighted(r, p.kinds);
        actions.push({
          ts: makeTs(r, p.hours, days), kind: kind,
          detail: kind === 'Bash' ? pick(r, p.bashDetails) : '',
          session: sid
        });
      }
    }
  });

  return {
    messages: messages, actions: actions, sessions: sessions,
    notes: p.notes.map(function (t) { return { text: t }; })
  };
}

function typeNames() {
  var html = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');
  var m = html.match(/var TYPES = (\{[\s\S]*?\n\});/);
  var T = eval('(' + m[1] + ')');
  var out = {};
  Object.keys(T).forEach(function (k) { out[k] = T[k].name; });
  return out;
}

(function main() {
  var NAMES = typeNames();
  var out = { generatedAt: new Date().toISOString(), demo: true, slices: [] };

  PERSONAS.forEach(function (p) {
    var rec = build(p);
    var rep = HR.analyze(rec, { kind: 'evidence', typeName: function (c) { return NAMES[c] || c; } });
    rep.meta.sources = ['虚构演示样本（非真实用户）'];
    rep.meta.sliceName = p.name;
    rep.meta.sliceDesc = p.desc;
    out.slices.push({ id: p.id, name: p.name, desc: p.desc, report: rep });
  });

  if (!fs.existsSync(OUT)) fs.mkdirSync(OUT);

  fs.writeFileSync(path.join(OUT, 'evidence.js'),
    '/* 演示数据：由 build-deploy.js 生成的虚构样本，不含任何真实记录 */\nwindow.HR_EVIDENCE = ' + JSON.stringify(out) + ';\n');

  fs.copyFileSync(path.join(DIR, 'analyzer.js'), path.join(OUT, 'analyzer.js'));
  /* PayTI 插画：默认不打包（版权属于 PayTI 官方）。
   * 需要连插画一起上线时：node build-deploy.js --with-payti-art
   * 不打包时，线上图鉴页会自动退回成文字名牌（.gk-art.noimg），不会报错。 */
  var withArt = process.argv.indexOf('--with-payti-art') >= 0;
  var artSrc = path.join(DIR, 'assets', 'payti');
  if (withArt && fs.existsSync(artSrc)) {
    var artOut = path.join(OUT, 'assets', 'payti');
    if (!fs.existsSync(artOut)) fs.mkdirSync(artOut, { recursive: true });
    fs.readdirSync(artSrc).forEach(function (f) {
      if (/\.png$/.test(f)) fs.copyFileSync(path.join(artSrc, f), path.join(artOut, f));
    });
    console.log('已打包 PayTI 插画 —— 注意：版权归 PayTI 官方，公开传播或商用需自行取得授权');
  } else {
    console.log('未打包 PayTI 插画（默认）。线上图鉴页会退回成文字名牌');
  }

  fs.copyFileSync(path.join(DIR, 'index.html'), path.join(OUT, 'index.html'));
  /* GitHub Pages 只支持从 / 或 /docs 发布，同步一份成品到 docs/ */
  var docsOut = path.join(DIR, 'docs');
  function copyDir(src, dst) {
    if (!fs.existsSync(dst)) fs.mkdirSync(dst, { recursive: true });
    fs.readdirSync(src, { withFileTypes: true }).forEach(function (ent) {
      var s = path.join(src, ent.name), d = path.join(dst, ent.name);
      if (ent.isDirectory()) copyDir(s, d);
      else fs.copyFileSync(s, d);
    });
  }
  copyDir(OUT, docsOut);

  console.log('dist 已生成：' + OUT + '（并同步到 docs/ 供 GitHub Pages 使用）');
  out.slices.forEach(function (s) {
    var r = s.report;
    console.log(' - ' + s.name + ' → ' + r.code + ' · ' + NAMES[r.code] + ' · ' + r.meta.actions + ' 步 / ' + r.meta.messages + ' 句 / ' + r.meta.sessions + ' 次任务 / 连续 ' + r.meta.streak + ' 天');
    console.log('   标签 ' + r.tags.join(' '));
    console.log('   金句 ' + r.quote);
    console.log('   五维 ' + HR.DIM_KEYS.map(function (k) { return k + '=' + r.dims[k].score; }).join(' '));
  });
})();
