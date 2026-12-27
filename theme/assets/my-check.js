/* my-check.js: "Measure me right". A drawing for every measurement, and a second look at numbers that can't both be true.

   MY.measureArt(key)          -> SVG: where the tape goes, from the side that shows it best (front, back, side, seated)
   MY.measureOther(key)        -> another way to take it: sitting, lying down, or without help
   MY.measureUnit(key, v, u)   -> a question when a number only makes sense in the other unit, else ''
   MY.measureDoubt(m)          -> [{id, keys, level: 'cannot' | 'again', title, why, fix}]
   'cannot' is geometry only: one loop of tape inside another, one height inside another. It is never about how a body
   ought to look. 'again' asks for a second reading and says when the numbers are perfectly right as they are. The limits
   are tried on many different bodies in tools/testing/checktest.js: very short, very tall, curved spines, wheelchair
   users, full legs, full stomachs, body builders. No message compares anybody with an average. */
(function () {
  'use strict';
  var MY = window.MY;

  /* ------------------------------------------------------------------ the figures (one style, four views) */
  var BODY = 'M108 60 C108 74 116 79 133 84 C143 87 147 96 149 112 L153 150 C156 168 158 182 159 198 L160 214 L152 214 L149 198 C146 180 142 166 139 150 L133 118 C131 132 125 142 124 153 C124 166 132 174 133 190 C133 226 126 258 122 288 C123 320 118 350 116 374 L122 384 L102 384 C104 350 106 318 105 290 C105 258 102 228 100 208 C98 228 95 258 95 290 C94 318 96 350 98 384 L78 384 L84 374 C82 350 77 320 78 288 C74 258 67 226 67 190 C68 174 76 166 76 153 C75 142 69 132 67 118 L61 150 C58 166 54 180 51 198 L48 214 L40 214 L41 198 C42 182 44 168 47 150 L51 112 C53 96 57 87 67 84 C84 79 92 74 92 60 Z';
  var HEAD = '<ellipse class="ma-b" cx="100" cy="38" rx="15" ry="21"/>';
  var FRONT = '<path class="ma-b" d="' + BODY + '"/>' + HEAD;
  var BACK = '<path class="ma-b" d="' + BODY + '"/><path class="ma-b" d="M100 14 C84 14 82 30 84 44 C86 56 92 62 100 62 C108 62 114 56 116 44 C118 30 116 14 100 14 Z"/>' +
    '<path class="ma-s" d="M86 100 C82 108 82 118 88 124 M114 100 C118 108 118 118 112 124 M100 86 V176"/>';
  // from the side, facing right
  var SIDE = '<path class="ma-b" d="M94 60 C92 74 82 82 80 100 C76 118 84 136 85 152 C82 164 72 176 74 192 C76 206 84 212 86 226 C88 250 90 270 90 290 C86 318 90 346 92 372 L92 384 L122 384 C120 376 110 374 108 370 C112 340 114 316 110 290 C114 262 118 238 118 212 C122 190 120 170 117 152 C122 138 124 124 121 112 C118 98 112 84 108 74 L108 60 Z"/>' +
    '<path class="ma-b" d="M100 14 C84 14 80 30 84 44 C86 54 92 60 100 62 C108 60 112 58 114 50 L119 42 L114 34 C114 22 110 14 100 14 Z"/>' +
    '<path class="ma-a" d="M94 96 C88 104 88 120 90 146 C90 166 94 182 98 200 L99 214 L107 214 L106 198 C106 180 104 164 104 146 C106 124 106 106 102 98 C100 94 97 94 94 96 Z"/>';
  // sitting on a hard chair, facing right
  var SEAT = '<path class="ma-c" d="M58 250 H122 M62 250 V340 M118 250 V340 M58 250 V160"/>' +
    '<path class="ma-b" d="M92 78 C88 92 76 98 74 116 C70 140 78 160 78 178 C70 198 64 220 68 238 C70 246 76 250 86 250 L156 250 C160 262 158 300 158 328 L156 340 L186 340 C184 332 174 330 172 326 C178 296 180 262 178 236 C176 222 168 216 156 216 L122 212 C124 200 116 190 112 178 C118 162 120 140 116 126 C114 108 108 98 106 88 L106 78 Z"/>' +
    '<path class="ma-b" d="M98 32 C82 32 78 48 82 62 C84 72 90 78 98 80 C106 78 110 76 112 68 L117 60 L112 52 C112 40 108 32 98 32 Z"/>' +
    '<path class="ma-a" d="M90 116 C84 124 84 140 88 160 C92 178 100 190 112 200 L150 206 L152 198 L118 190 C108 180 102 168 102 156 C104 140 104 126 100 118 C96 112 92 112 90 116 Z"/>';

  function tape(d) { return '<path class="ma-t" d="' + d + '"/>'; }
  function hid(d) { return '<path class="ma-h" d="' + d + '"/>'; }
  function dot(x, y) { return '<circle class="ma-d" cx="' + x + '" cy="' + y + '" r="2.6"/>'; }
  function txt(x, y, s, a) { return '<text class="ma-x" x="' + x + '" y="' + y + '" text-anchor="' + (a || 'start') + '">' + s + '</text>'; }
  function arrows(x, y0, y1) {   // a straight measure with an end bar at both ends
    return tape('M' + x + ' ' + y0 + ' V' + y1) + tape('M' + (x - 5) + ' ' + y0 + ' H' + (x + 5) + ' M' + (x - 5) + ' ' + y1 + ' H' + (x + 5));
  }
  /* two views next to each other: round the front, and level from the side */
  function round2(y, xf, xs, front, side, y0, h, note) {
    var sag = 5;
    return { box: [30, y0, 316, h], svg:
      '<g>' + FRONT + hid('M' + (200 - xf) + ' ' + y + ' Q100 ' + (y - sag * 2) + ' ' + xf + ' ' + y) + tape('M' + (200 - xf) + ' ' + y + ' Q100 ' + (y + sag * 2) + ' ' + xf + ' ' + y) + (front || '') + '</g>' +
      '<g transform="translate(140 0)">' + SIDE + tape('M' + xs[0] + ' ' + y + ' H' + xs[1]) + '<path class="ma-g" d="M' + (xs[0] - 22) + ' ' + y + ' H' + (xs[1] + 34) + '"/>' + (side || '') + '</g>' + (note || '') };
  }
  var ART = {
    height: function () { return { box: [30, 0, 180, 400], svg: '<path class="ma-c" d="M70 4 V386 H190"/>' + SIDE + '<path class="ma-g" d="M70 14 H160"/>' + arrows(150, 14, 384) + txt(158, 200, 'no shoes') }; },
    chest: function () { return round2(117, 133, [79, 122], '', '', 60, 130, txt(268, 102, 'level') + txt(268, 114, 'all round')); },
    waist: function () { return round2(153, 124, [84, 118], '<circle class="ma-s" cx="100" cy="166" r="1.6"/>' + txt(105, 175, 'navel'), '', 92, 126, txt(268, 138, 'level') + txt(268, 150, 'all round')); },
    hip: function () { return round2(192, 133, [73, 121], '', '', 130, 126, txt(268, 178, 'fullest part,') + txt(268, 190, 'feet together')); },
    neck: function () { return { box: [44, 6, 112, 96], svg: FRONT + hid('M91 73 Q100 68 109 73') + tape('M90 73 Q100 84 110 73') + dot(100, 78) + txt(118, 62, 'one finger') + txt(118, 70, 'under the tape') }; },
    shoulder: function () { return { box: [34, 6, 132, 120], svg: BACK + tape('M66 85 Q100 80 134 85') + dot(66, 85) + dot(134, 85) + txt(140, 78, 'bony tip') }; },
    backLen: function () { return { box: [20, 10, 170, 190], svg: BACK + tape('M100 76 V153') + dot(100, 76) + dot(100, 153) + '<path class="ma-g" d="M70 153 H130"/>' + txt(120, 66, 'the bump at') + txt(120, 76, 'the nape') + txt(160, 150, 'waist', 'middle') }; },
    armLen: function () { return { box: [30, 60, 190, 170], svg: BACK.replace(BODY, BODY.replace('L153 150 C156 168 158 182 159 198 L160 214 L152 214 L149 198 C146 180 142 166 139 150', 'L160 148 C162 156 158 166 150 178 L140 194 L133 190 L142 172 C146 162 147 156 145 150')) +
      tape('M134 85 C146 92 152 118 160 149 C162 158 156 170 148 182 L142 191') + dot(134, 85) + dot(142, 191) + txt(166, 150, 'over the') + txt(166, 160, 'bent elbow') + txt(148, 202, 'wrist bone') + txt(142, 82, 'bony tip') }; },
    bicep: function () { return { box: [92, 66, 110, 90], svg: FRONT + hid('M137 124 Q143 118 151 123') + tape('M136 125 Q144 132 151 125') + txt(158, 124, 'arm hanging') + txt(158, 132, 'relaxed') }; },
    wrist: function () { return { box: [110, 156, 84, 66], svg: FRONT + hid('M149 198 Q154 195 159 198') + tape('M149 199 Q154 203 159 199') + txt(165, 200, 'over the bone') }; },
    inseam: function () { return { box: [14, 176, 232, 220], svg: FRONT + '<path class="ma-c" d="M40 385 H170"/><rect class="ma-k" x="92" y="209" width="16" height="6" rx="1"/>' + arrows(100, 214, 384) + txt(166, 206, 'hold a book') + txt(166, 217, 'up snugly') + txt(144, 379, 'floor') }; },
    rise: function () { return { box: [30, 90, 190, 260], svg: SEAT + '<path class="ma-g" d="M52 178 H134"/>' + arrows(95, 178, 250) + dot(95, 178) + txt(136, 176, 'waist') + txt(130, 268, 'hard seat', 'middle') }; },
    thigh: function () { return { box: [30, 176, 176, 120], svg: FRONT + hid('M102 217 Q116 210 131 216') + tape('M102 218 Q116 228 131 217') + txt(166, 220, 'just below') + txt(166, 228, 'the crotch') }; }
  };
  MY.measureArt = function (key) {
    var a = ART[key] && ART[key]();
    if (!a) return '';
    return '<svg class="ma" viewBox="' + a.box.join(' ') + '" aria-hidden="true" style="--ma:' + MY.round(Math.max(a.box[2] / 230, a.box[3] / 190), 2) + '">' + a.svg + '</svg>';
  };

  var OTHER = {
    height: 'Can\'t stand straight, or don\'t stand? Lie flat and measure from the top of the head to the heel, or stretch both arms out and measure from fingertip to fingertip. Only the mannequin uses this number: no pattern line depends on it.',
    chest: 'Sitting is fine. Pass the tape round your back like a towel, then lean forward a little so it slides level.',
    waist: 'If there is no clear crease, tie a ribbon round your middle, move about, and measure where it settles. Sit if you mostly sit: that is the size the garment has to be.',
    hip: 'If you sit most of the day, measure sitting too and use the larger number: seated hips are wider, and a skirt or trousers must allow for it.',
    neck: 'A necklace that sits at the base of your neck, laid flat and measured, gives the same number.',
    shoulder: 'Alone? Measure a shirt whose shoulder seams sit right on your shoulder points, straight across the back.',
    backLen: 'With a curved back, let the tape follow the curve. The longer number is the right one.',
    armLen: 'If your arms differ, measure both and use the longer one. You can shorten one sleeve when you hem.',
    bicep: 'If your arms differ, use the fuller one.',
    wrist: 'Wear a watch every day? Measure over it.',
    inseam: 'Lie down or sit with the leg out and measure from the crotch to the heel. Or measure the inside leg of trousers that are the right length.',
    rise: 'On a cushion or in a wheelchair, slide a hard book under you first, then measure down to the book.',
    thigh: 'If your legs differ, use the fuller one.'
  };
  MY.measureOther = function (key) { return OTHER[key] || ''; };

  /* a number that only makes sense in the other unit (92 typed while the page shows inches) */
  MY.measureUnit = function (key, v, u) {
    var f = MY.M_FIELDS.filter(function (x) { return x[0] === key; })[0];
    if (!f || !(v > 0)) return '';
    var cm = u === 'in' ? v * 2.54 : v;
    if (cm >= f[3] && cm <= f[4]) return '';
    var other = u === 'in' ? v : v * 2.54;
    if (other < f[3] || other > f[4]) return '';
    return u === 'in' ? 'That looks like centimetres, but this page is set to inches.' : 'That looks like inches, but this page is set to centimetres.';
  };

  /* ------------------------------------------------------------------ two numbers that can't both be true */
  function L(cm) { return MY.len(cm); }
  MY.measureDoubt = function (m) {
    var out = [], hull = 1 + 2 / Math.PI;   // a band round two equal circles side by side is this many times one circle
    function add(id, level, keys, title, why, fix) { out.push({ id: id, level: level, keys: keys, title: title, why: why, fix: fix }); }
    var has = function () { return Array.prototype.every.call(arguments, function (k) { return m[k] > 0; }); };
    if (has('thigh', 'hip')) {
      if (m.thigh >= m.hip) add('thigh-hip', 'cannot', ['thigh', 'hip'], 'Thigh and hip', 'The hip tape goes round the tops of both legs, so it has to be longer than the tape round one leg. Here one thigh is ' + L(m.thigh) + ' and the hip is ' + L(m.hip) + '.', 'Often the two numbers are swapped, or the hip was taken too high up.');
      else if (m.thigh * hull > m.hip * 1.18) add('thigh-hip', 'again', ['thigh', 'hip'], 'Thigh and hip', 'Two legs of ' + L(m.thigh) + ' side by side need a tape of about ' + L(m.thigh * hull) + ' round both, and the hip says ' + L(m.hip) + '.', 'Take the hip at the fullest place, which can be lower than the hip bones, round the tops of the legs.');
    }
    if (has('inseam', 'rise', 'height') && m.inseam + m.rise >= m.height) add('leg-height', 'cannot', ['inseam', 'rise', 'height'], 'Inside leg, body rise and height', 'Floor to crotch and seat to waist stack up to your waist, so together they stay below your height. Here they come to ' + L(m.inseam + m.rise) + ' and your height is ' + L(m.height) + '.', 'Trouser labels give the outside or a printed length: measure from the crotch down.');
    else if (has('inseam', 'rise', 'height', 'backLen') && m.inseam + m.rise + m.backLen > m.height - 6) add('back-height', 'again', ['inseam', 'rise', 'backLen'], 'Inside leg, body rise and back length', 'Leg, rise and back stacked up reach from the floor to the nape of the neck: ' + L(m.inseam + m.rise + m.backLen) + '. Your height of ' + L(m.height) + ' leaves less than a neck and a head above it.', 'If your back is curved and the tape followed it, this is right as it is: keep it.');
    if (has('rise', 'inseam') && m.rise > m.inseam) add('rise-leg', 'again', ['rise', 'inseam'], 'Body rise and inside leg', 'The body rise, from the waist to the chair, is longer here than the whole inside leg.', 'The two may be swapped. If they are not, keep them: the trousers are drafted from both.');
    if (has('neck', 'shoulder')) {
      if (m.neck / Math.PI >= m.shoulder) add('neck-shoulder', 'cannot', ['neck', 'shoulder'], 'Neck and shoulder width', 'A neck of ' + L(m.neck) + ' round is ' + L(m.neck / Math.PI) + ' across, and the shoulders are ' + L(m.shoulder) + ' across: the neck can\'t be the wider one.', 'Shoulder width is one straight line across the back, not round the body.');
    }
    if (has('shoulder', 'chest') && m.shoulder > m.chest * 0.66) add('shoulder-chest', 'again', ['shoulder', 'chest'], 'Shoulder width and chest', 'The line across the back is ' + L(m.shoulder) + ' and the whole way round is ' + L(m.chest) + ': the back alone would take up two thirds of the way round.', 'Go from bony tip to bony tip, not down over the arms.');
    if (has('wrist', 'bicep') && m.wrist >= m.bicep) add('wrist-arm', 'again', ['wrist', 'bicep'], 'Wrist and upper arm', 'The wrist is as big round here as the upper arm.', 'The two may be swapped. If a wrist is swollen or braced, keep the number: the cuff has to go over it.');
    if (has('armLen', 'height') && m.armLen > m.height * 0.45) add('arm-height', 'again', ['armLen', 'height'], 'Arm length and height', 'From the shoulder to the wrist is ' + L(m.armLen) + ' here, for a height of ' + L(m.height) + '.', 'Start at the bony shoulder tip, not at the neck, and stop at the wrist bone.');
    if (has('neck', 'chest') && m.neck > m.chest * 0.6) add('neck-chest', 'again', ['neck', 'chest'], 'Neck and chest', 'The neck is ' + L(m.neck) + ' round and the chest ' + L(m.chest) + '.', 'The neck tape sits at the base of the neck, not over the shoulders.');
    return out;
  };
  /* the ones that are still open: a person can say "they're right" and is not asked again about the same two numbers */
  MY.doubtKey = function (d, m) { return d.id + ':' + d.keys.map(function (k) { return MY.round(m[k]); }).join(','); };
  MY.openDoubts = function (m, sure) {
    sure = sure || [];
    return MY.measureDoubt(m).filter(function (d) { return sure.indexOf(MY.doubtKey(d, m)) < 0; }).map(function (d) { d.key = MY.doubtKey(d, m); return d; });
  };
})();
