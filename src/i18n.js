const T = {
  ja: {
    tagline: '地面が忘れる前に、追いつけ。', lead: 'キツネの足跡をたどって、海まで歩く。雪は埋まり、砂は崩れ、石は乾く。跡が消えたら、耳をすます。',
    start: '追いかける', lab: 'ラボ', play: 'あそぶ', sound: '音', on: 'オン', off: 'オフ', other: 'English', how: '矢印 / WASD、または行きたい所を押し続ける', loading: '地面を焼いています', nogl: 'WebGL2 と浮動小数テクスチャに対応したブラウザが必要です。',
    grounds: ['雪', '落ち葉', '苔', '泥', '浅瀬', '石畳', '砂'],
    rules: ['降る雪が、跡を埋めていく', '散った葉は、もう戻らない', '踏まれた苔は、ゆっくり起き上がる', '深い跡に、水がしみ出す', '水は、すぐに忘れる', 'ぬれた足だけが、跡を残す', '崩れて、風と波が消していく'],
    yelp: 'コンッ', strip: 'まだ読める足跡', fox: 'キツネ', you: 'あなた',
    endTitle: '追いついた。', endLead: (l, a) => `歩いた ${a} 歩のうち、地面はまだ ${l} 歩を覚えている。`, again: 'もう一度', save: '地図を保存', time: '時間',
    tool: '付ける跡', tools: ['長靴', 'キツネ', '車輪', '玉', '指'], weight: '重さ', speed: '忘れる速さ', view: '見かた', views: ['完成', '高さ', '法線', '色', '光と影', '水とぬれ', '記憶'], goto: '地面', clear: '跡をすべて消す', section: '断面', sectionNote: '高さは 4 倍に強調', table: '水位', labHow: 'ドラッグで跡を付ける。矢印 / WASD で歩く。',
    viewNotes: ['', '青は沈んだ所、橙は盛り上がった所。線は 1cm ごと', '面の向きを色にしたもの', '光を当てる前の色', '太陽の当たり方と、くぼみの暗さ', '青は水の深さ、水色はぬれた面', '明るいほど、はっきり残っている']
  },
  en: {
    tagline: 'Catch up before the ground forgets.', lead: 'Follow the fox to the sea by its tracks. Snow fills in, sand slumps, stone dries. When the trail is gone, listen.',
    start: 'Follow the fox', lab: 'Lab', play: 'Play', sound: 'Sound', on: 'on', off: 'off', other: '日本語', how: 'Arrows / WASD, or press and hold where you want to go', loading: 'Baking the ground', nogl: 'This needs a browser with WebGL2 and float render targets.',
    grounds: ['Snow', 'Leaves', 'Moss', 'Mud', 'Shallows', 'Stone', 'Sand'],
    rules: ['Falling snow fills the prints', 'Scattered leaves never go back', 'Trodden moss slowly rises again', 'Water seeps into deep prints', 'Water forgets at once', 'Only wet feet leave a mark', 'It slumps, then wind and waves erase it'],
    yelp: 'Yip!', strip: 'Tracks you can still read', fox: 'Fox', you: 'You',
    endTitle: 'You caught up.', endLead: (l, a) => `Of your ${a} steps, the ground still remembers ${l}.`, again: 'Again', save: 'Save the map', time: 'Time',
    tool: 'Print', tools: ['Boot', 'Fox', 'Wheel', 'Ball', 'Finger'], weight: 'Weight', speed: 'Forgetting speed', view: 'View', views: ['Final', 'Height', 'Normals', 'Colour', 'Light', 'Water', 'Memory'], goto: 'Ground', clear: 'Clear all prints', section: 'Cross-section', sectionNote: 'Height exaggerated 4×', table: 'water table', labHow: 'Drag to leave prints. Arrows / WASD to walk.',
    viewNotes: ['', 'Blue is pressed down, orange is pushed up. One line per centimetre', 'Surface direction as colour', 'Colour before any light', 'Sunlight and the darkness of hollows', 'Blue is water depth, cyan is wet ground', 'The brighter, the clearer the trace']
  }
}
const want = new URLSearchParams(location.search).get('lang') || (() => { try { return localStorage.getItem('fumiato-lang') } catch { return null } })()
export let lang = want === 'en' ? 'en' : 'ja'
export let t = T[lang]
export function setLang(l) { lang = l; t = T[l]; try { localStorage.setItem('fumiato-lang', l) } catch { /* 保存できなくても遊べる */ } }
