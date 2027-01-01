// Little figures and the seven 10-minute stretch sessions. Every session adds up to 600 seconds.
const POSES = (() => {
  const TOP = '#D07F66', LEG = '#33486B', SKIN = '#B9805F', BACK = '#5C7391', HAIR = '#2B2A35', PROP = '#A9B6C0';
  const line = (pts, c, w) => `<path d="M${pts.map((p) => p.join(' ')).join('L')}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  // n neck, p hips, h head, a arms [elbow, hand], l legs [knee, foot]; the first limb is the far one when there are two
  const fig = ({ n, p, h, a = [], l = [], sh, hp, bend, prop = '', over = '' }) => {
    const mid = bend || [(n[0] + p[0]) / 2, (n[1] + p[1]) / 2];
    const leg = (q, i) => line([hp ? hp[i] : p, ...q], l.length > 1 && !i && !hp ? BACK : LEG, 8.5) + `<circle cx="${q[1][0]}" cy="${q[1][1]}" r="4" fill="${SKIN}"/>`;
    const arm = (q, i) => { const s = sh ? sh[i] : [n[0] * .9 + p[0] * .1, n[1] * .9 + p[1] * .1]; return line([s, ...q], SKIN, 5.500) + line([s, [(s[0] + q[0][0]) / 2, (s[1] + q[0][1]) / 2]], TOP, 7); };
    const far = a.length > 1 && !sh ? arm(a[0], 0) : '', near = a.length > 1 && !sh ? [a[1]] : a;
    const nk = [n[0] + (h[0] - n[0]) * .5, n[1] + (h[1] - n[1]) * .5];
    return prop + far + l.map(leg).join('') + line([n, nk], SKIN, 5) +
      `<path d="M${n.join(' ')}Q${mid.join(' ')} ${p.join(' ')}" fill="none" stroke="${TOP}" stroke-width="${sh ? 17 : 13}" stroke-linecap="round"/>` +
      `<circle cx="${h[0]}" cy="${h[1]}" r="7.500" fill="${SKIN}"/><path d="M${h[0] - 7.5} ${h[1]}a7.500 7.500 0 0 1 15 0q-7 -4 -15 0z" fill="${HAIR}" transform="rotate(${Math.round(Math.atan2(h[1] - n[1], h[0] - n[0]) * 57.3 + 90)} ${h[0]} ${h[1]})"/>` +
      near.map((q, i) => arm(q, sh ? i : 1)).join('') + over;
  };
  const wall = (x) => `<path d="M${x} 6V91" stroke="${PROP}" stroke-width="4" stroke-linecap="round"/>`;
  const chair = `<path d="M34 34V89M34 67H62V89" fill="none" stroke="${PROP}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
  const stand = { l: [[[53, 72], [51, 87]], [[59, 72], [61, 87]]] };
  const lie = { h: [101, 81], n: [90, 83] };
  const sit = { p: [60, 76], hp: [[56, 78], [64, 78]], l: [[[36, 83], [64, 87]], [[84, 83], [56, 87]]] };   // cross-legged, from the front
  const sho = [[52, 45], [68, 45]];
  const P = {
    child: { p: [40, 71], n: [72, 78], bend: [58, 60], h: [82, 82], a: [[[90, 85], [106, 87]]], l: [[[60, 86], [32, 87]]] },
    childside: { p: [40, 71], n: [72, 76], bend: [58, 58], h: [82, 80], a: [[[86, 74], [104, 80]], [[92, 86], [110, 87]]], l: [[[60, 86], [32, 87]]] },
    cat: { p: [42, 62], n: [78, 62], bend: [60, 42], h: [87, 70], a: [[[79, 75], [78, 87]]], l: [[[42, 86], [20, 87]]] },
    dog: { p: [58, 38], n: [82, 62], h: [87, 73], a: [[[93, 75], [104, 87]]], l: [[[46, 64], [36, 87]]] },
    lunge: { p: [50, 64], n: [54, 36], h: [56, 24], a: [[[64, 50], [73, 60]]], l: [[[36, 86], [14, 87]], [[74, 64], [74, 87]]] },
    openlunge: { p: [48, 64], n: [66, 46], h: [75, 38], a: [[[68, 66], [70, 87]], [[64, 30], [64, 14]]], l: [[[32, 80], [12, 87]], [[80, 62], [82, 87]]] },
    sitfold: { p: [34, 80], n: [62, 66], bend: [46, 64], h: [72, 68], a: [[[78, 78], [94, 80]]], l: [[[62, 85], [98, 86]]] },
    lietwist: { ...lie, p: [60, 83], a: [[[88, 68], [82, 55]]], l: [[[46, 74], [30, 84]], [[42, 66], [28, 78]]] },
    rest: { ...lie, p: [58, 84], a: [[[76, 87], [62, 87]]], l: [[[38, 85], [16, 85]]] },
    butterfly: { n: [60, 44], h: [60, 31], sh: sho, p: [60, 76], hp: [[57, 78], [63, 78]], l: [[[32, 80], [57, 87]], [[88, 80], [63, 87]]], a: [[[46, 62], [56, 83]], [[74, 62], [64, 83]]] },
    figure4: { ...lie, p: [64, 82], a: [[[80, 68], [58, 60]]], l: [[[58, 58], [38, 60]], [[70, 56], [50, 52]]] },
    pigeon: { p: [48, 78], n: [58, 50], h: [61, 38], a: [[[68, 66], [72, 86]]], l: [[[28, 85], [8, 87]], [[74, 84], [54, 87]]] },
    squat: { p: [42, 72], n: [54, 46], h: [59, 35], a: [[[66, 60], [74, 50]]], l: [[[66, 62], [56, 87]]] },
    baby: { ...lie, p: [66, 80], a: [[[82, 62], [66, 42]]], l: [[[76, 58], [64, 38]]] },
    door: { ...stand, p: [56, 56], n: [57, 29], h: [58, 17], a: [[[72, 31], [72, 15]]], prop: wall(78) },
    cross: { p: [60, 58], n: [60, 32], h: [60, 19], sh: [[52, 33], [68, 33]], hp: [[56, 60], [64, 60]], l: [[[55, 73], [54, 87]], [[65, 73], [66, 87]]], a: [[[46, 46], [57, 41]], [[56, 37], [38, 35]]] },
    triceps: { p: [60, 58], n: [60, 34], h: [60, 22], sh: [[52, 35], [68, 35]], hp: [[56, 60], [64, 60]], l: [[[55, 73], [54, 87]], [[65, 73], [66, 87]]], a: [[[44, 18], [72, 12]], [[74, 14], [62, 34]]] },
    thread: { p: [42, 60], n: [72, 78], h: [82, 82], a: [[[88, 66], [98, 86]], [[58, 86], [42, 86]]], l: [[[42, 86], [20, 87]]] },
    puppy: { p: [46, 56], n: [74, 77], h: [84, 81], a: [[[92, 85], [108, 87]]], l: [[[46, 86], [24, 87]]] },
    clasp: { ...stand, p: [56, 56], n: [58, 29], h: [61, 17], a: [[[44, 40], [34, 50]]] },
    stfold: { p: [54, 44], n: [70, 64], bend: [64, 46], h: [73, 76], a: [[[70, 76], [66, 87]]], l: [[[57, 66], [55, 87]]] },
    calf: { p: [54, 54], n: [72, 34], h: [78, 23], a: [[[86, 42], [96, 36]]], l: [[[41, 71], [28, 87]], [[72, 68], [68, 87]]], prop: wall(101) },
    calfbent: { p: [54, 58], n: [70, 36], h: [76, 25], a: [[[86, 44], [96, 38]]], l: [[[52, 77], [34, 87]], [[74, 69], [68, 87]]], prop: wall(101) },
    halfsplit: { p: [44, 64], n: [66, 52], h: [76, 50], a: [[[72, 70], [74, 87]]], l: [[[44, 86], [22, 87]], [[68, 76], [94, 84]]] },
    strap: { ...lie, p: [62, 83], a: [[[78, 68], [70, 54]]], l: [[[40, 85], [18, 85]], [[63, 60], [62, 36]]], over: `<path d="M70 54L62 33" stroke="#C98A4B" stroke-width="2.500"/>` },
    sphinx: { p: [52, 83], n: [80, 62], bend: [70, 82], h: [86, 50], a: [[[80, 84], [98, 87]]], l: [[[32, 85], [10, 87]]] },
    knees: { ...lie, p: [66, 81], a: [[[86, 66], [72, 60]]], l: [[[80, 62], [58, 60]]] },
    sittwist: { p: [48, 80], n: [51, 50], h: [53, 38], a: [[[38, 66], [32, 86]], [[62, 62], [70, 66]]], l: [[[74, 85], [102, 86]], [[68, 60], [64, 87]]] },
    bridge: { h: [101, 83], n: [91, 82], p: [62, 62], a: [[[78, 87], [62, 87]]], l: [[[40, 60], [40, 87]]] },
    neck: { ...sit, n: [60, 44], h: [67, 32], sh: sho, a: [[[44, 62], [40, 80]], [[88, 34], [75, 24]]] },
    chin: { ...sit, n: [60, 44], h: [60, 31], sh: sho, a: [[[44, 62], [40, 80]], [[74, 54], [64, 38]]] },
    rolls: { ...sit, n: [60, 42], h: [60, 31], sh: [[51, 41], [69, 41]], a: [[[42, 60], [40, 80]], [[78, 60], [80, 80]]], over: '<path d="M38 44a8 8 0 1 1 5 7M82 44a8 8 0 1 0 -5 7" fill="none" stroke="#C98A4B" stroke-width="2.200" stroke-linecap="round"/>' },
    wrist: { ...sit, n: [60, 44], h: [60, 31], sh: sho, a: [[[42, 56], [54, 62]], [[76, 60], [54, 54]]] },
    sidebend: { ...sit, n: [66, 46], h: [75, 36], bend: [58, 58], sh: [[58, 48], [74, 48]], a: [[[66, 24], [90, 20]], [[84, 66], [90, 85]]] },
    chairhip: { p: [44, 60], n: [56, 34], h: [61, 23], a: [[[66, 46], [70, 54]]], l: [[[68, 61], [68, 87]], [[72, 56], [58, 52]]], prop: chair },
    ankle: { p: [44, 60], n: [46, 32], h: [48, 20], a: [[[54, 46], [56, 58]]], l: [[[68, 62], [68, 87]], [[70, 60], [92, 70]]], prop: chair, over: '<path d="M101 60a11 11 0 1 1 -7 -3" fill="none" stroke="#C98A4B" stroke-width="2.200" stroke-linecap="round"/>' },
    quad: { p: [56, 54], n: [57, 27], h: [59, 15], a: [[[70, 36], [84, 34]], [[46, 42], [40, 56]]], l: [[[57, 71], [57, 87]], [[56, 73], [38, 60]]], prop: wall(90) },
    kneel: { p: [54, 72], n: [44, 46], h: [40, 34], a: [[[32, 62], [28, 86]]], l: [[[78, 86], [48, 87]]] },
    kneewall: { p: [52, 62], n: [58, 35], h: [61, 23], a: [[[76, 44], [92, 38]]], l: [[[38, 86], [18, 87]], [[82, 62], [76, 87]]], prop: wall(97) },
    sidequad: { ...lie, p: [60, 82], a: [[[78, 66], [54, 60]]], l: [[[38, 85], [16, 86]], [[36, 74], [52, 60]]] }
  };
  const floor = `<path d="M4 91H116" stroke="${PROP}" stroke-width="2" stroke-linecap="round"/>`;
  // plants behind the figure: one pair inside the picture, one pair at the sides where it is wide enough
  const leaf = (x, y, turn, size, c) => `<path transform="translate(${x} ${y}) rotate(${turn}) scale(${size})" d="M0 0C-5 -7 -5 -17 0 -24C5 -17 5 -7 0 0z" fill="${c}"/>`;
  const pot = (x, w, h, c) => `<path d="M${x - w} ${91 - h}H${x + w}L${x + w * .75} 91H${x - w * .75}z" fill="${c}"/>`;
  const bush = (x, y, k, c, d) => [-52, -26, 0, 26, 52].map((t, i) => leaf(x, y, t, k * (1.25 - Math.abs(t) / 110), i % 2 ? d : c)).join('');
  const plants = `<g opacity=".75">${bush(6, 78, 1.1, '#8FB29A', '#7DA38A')}${pot(6, 6.500, 13, '#D9B08C')}</g>` + `<g opacity=".75">${bush(113, 80, .8, '#9DB98F', '#88A87B')}${pot(113, 5.500, 11, '#B9C4CC')}</g>` +
    `<path d="M-27 80C-30 60 -24 46 -28 30M-27 62C-20 56 -18 50 -18 44M-27 54C-35 50 -37 42 -36 36" fill="none" stroke="#6F9279" stroke-width="2" stroke-linecap="round"/>${leaf(-28, 34, -8, 1, '#7FA58C')}${leaf(-18, 47, 24, .9, '#8FB29A')}${leaf(-36, 39, -24, .9, '#6F9A7E')}${leaf(-26, 60, 48, .7, '#7FA58C')}${pot(-27, 9, 16, '#C98F72')}` +
    `${bush(147, 76, 1.500, '#7FA58C', '#6F9A7E')}${pot(147, 9, 16, '#8C9FB0')}`;
  return Object.fromEntries(Object.entries(P).map(([k, v]) => [k, plants + floor + fig(v)]));
})();
// [figure, name, seconds (per side if two), sides, how]
const AREAS = {
  whole: ['Whole body', [
    ['child', 'Child’s pose', 90, 1, 'Sit back on your heels, reach forward and let your forehead rest.'],
    ['cat', 'Cat and cow', 90, 1, 'On hands and knees, round your back as you breathe out, then dip it as you breathe in.'],
    ['dog', 'Downward dog', 60, 1, 'Lift your hips high. Bend your knees as much as you like.'],
    ['openlunge', 'Lunge with a twist', 60, 2, 'Step into a long lunge, one hand down, and open the other arm to the ceiling.'],
    ['sitfold', 'Seated forward fold', 90, 1, 'Legs long, fold from the hips and stop where it still feels easy.'],
    ['lietwist', 'Lying twist', 45, 2, 'On your back, let both knees fall to one side and look the other way.'],
    ['rest', 'Rest and breathe', 60, 1, 'Lie flat. Breathe in for four, out for six.']]],
  hips: ['Hips', [
    ['butterfly', 'Butterfly', 90, 1, 'Soles of the feet together, knees wide, sit tall.'],
    ['lunge', 'Low lunge', 60, 2, 'Back knee down. Tuck your tailbone and ease your hips forward.'],
    ['figure4', 'Figure four', 60, 2, 'On your back, cross an ankle over the other knee and draw the legs in.'],
    ['pigeon', 'Pigeon', 60, 2, 'Front shin across, back leg long. If your knee complains, do figure four instead.'],
    ['squat', 'Deep squat hold', 60, 1, 'Feet wide, sink low, elbows inside your knees. Hold on to something if you need to.'],
    ['baby', 'Happy baby', 90, 1, 'On your back, hold your feet and rock gently from side to side.']]],
  chest: ['Chest and shoulders', [
    ['door', 'Doorway chest stretch', 45, 2, 'Forearm on the door frame, turn your chest gently away.'],
    ['cross', 'Arm across the body', 45, 2, 'Draw one arm across your chest and keep that shoulder low.'],
    ['thread', 'Thread the needle', 60, 2, 'On hands and knees, slide one arm under and rest on that shoulder.'],
    ['triceps', 'Overhead reach', 45, 2, 'Hand behind your head, the other hand eases the elbow back.'],
    ['puppy', 'Puppy pose', 90, 1, 'Hips over knees, walk your hands forward and let your chest sink.'],
    ['clasp', 'Hands behind the back', 60, 1, 'Clasp your hands behind you, open your chest and lift a little.'],
    ['child', 'Child’s pose', 60, 1, 'Sit back on your heels, arms long, and let your shoulders go.']]],
  legs: ['Hamstrings and calves', [
    ['stfold', 'Standing forward fold', 60, 1, 'Soft knees, fold from the hips and let your head hang.'],
    ['calf', 'Calf stretch, straight leg', 45, 2, 'Hands on the wall, back leg straight, heel down.'],
    ['calfbent', 'Calf stretch, bent knee', 45, 2, 'Same position, now bend the back knee and keep the heel down.'],
    ['halfsplit', 'Half split', 60, 2, 'Kneel, straighten the front leg and lean over it with a long back.'],
    ['strap', 'Lying leg raise', 60, 2, 'On your back, a towel around one foot, bring the leg up until it feels snug.'],
    ['sitfold', 'Seated forward fold', 60, 1, 'Legs long, fold from the hips and breathe.'],
    ['dog', 'Downward dog', 60, 1, 'Hips high. Pedal your heels one at a time.']]],
  back: ['Back and spine', [
    ['cat', 'Cat and cow', 90, 1, 'Round your back as you breathe out, dip it as you breathe in.'],
    ['sphinx', 'Sphinx', 60, 1, 'On your belly, elbows under shoulders, chest forward. Ease off if your lower back pinches.'],
    ['childside', 'Child’s pose, side reach', 45, 2, 'Walk both hands to one side to stretch the opposite ribs.'],
    ['lietwist', 'Lying twist', 60, 2, 'Let both knees fall to one side and keep both shoulders down.'],
    ['knees', 'Knees to chest', 60, 1, 'Hug your knees in and rock a little.'],
    ['sittwist', 'Seated twist', 45, 2, 'Sit tall, cross one foot over and turn towards the bent knee.'],
    ['bridge', 'Slow bridge', 90, 1, 'Feet flat, lift your hips slowly and lower one bone at a time.']]],
  desk: ['Neck, wrists and desk', [
    ['neck', 'Neck tilt', 45, 2, 'Ear towards shoulder. Rest your hand on your head without pulling.'],
    ['chin', 'Chin tucks', 60, 1, 'Slide your chin straight back, hold three seconds and let go.'],
    ['wrist', 'Wrist stretch, palm up', 45, 2, 'Arm out, palm up, ease your fingers down and back.'],
    ['wrist', 'Wrist stretch, palm down', 45, 2, 'Arm out, palm down, ease the back of your hand towards you.'],
    ['rolls', 'Shoulder rolls', 60, 1, 'Slow circles, up, back and down.'],
    ['sidebend', 'Seated side bend', 45, 2, 'One hand down, the other arm over, and stay long on both sides.'],
    ['chairhip', 'Chair hip stretch', 60, 2, 'Sitting, ankle over the other knee, lean forward with a long back.']]],
  quads: ['Quads and ankles', [
    ['quad', 'Standing quad stretch', 45, 2, 'Hold a wall, draw your heel towards your seat, knees together.'],
    ['lunge', 'Low lunge', 60, 2, 'Back knee down, ease your hips forward.'],
    ['kneel', 'Kneeling lean back', 90, 1, 'Sit back over your heels and lean back a little. Pad your knees, and skip it if they hurt.'],
    ['ankle', 'Ankle circles', 45, 2, 'Lift one foot and draw slow circles, both directions.'],
    ['kneewall', 'Knee to the wall', 45, 2, 'Heel down, rock your knee towards the wall and back.'],
    ['squat', 'Deep squat hold', 60, 1, 'Sink low with your heels down if you can.'],
    ['sidequad', 'Side-lying quad stretch', 30, 2, 'On your side, hold the top foot behind you.']]]
};
const WEEK = ['whole', 'hips', 'chest', 'legs', 'back', 'desk', 'quads'];   // Sunday first
