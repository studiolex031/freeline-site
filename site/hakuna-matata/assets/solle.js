/* Solle — Hakuna Matatas huvudmaskot. Originaldesign: ett litet lejon med
   regnbågsman som en sol. Egen SVG, inga filmreferenser. */
(function (root) {
  'use strict';
  var MANE = ['#f97316', '#ec4899', '#8b5cf6', '#38bdf8', '#22c55e', '#eab308'];

  function solleSVG(mood, maneScale, idSuffix) {
    mood = mood || 'glad';
    var ms = maneScale || 1;
    var uid = idSuffix || Math.random().toString(36).slice(2, 7);
    var petals = '';
    for (var i = 0; i < 18; i++) {
      var angle = i * 20;
      petals += '<ellipse cx="150" cy="52" rx="27" ry="54" fill="' + MANE[i % MANE.length] +
        '" opacity="0.95" transform="rotate(' + angle + ' 150 150)"/>';
    }
    var eyes, mouth, extra = '';
    if (mood === 'somnig') {
      eyes = '<path d="M102 142 q14 10 28 0" stroke="#7c2d12" stroke-width="6" fill="none" stroke-linecap="round"/>' +
             '<path d="M170 142 q14 10 28 0" stroke="#7c2d12" stroke-width="6" fill="none" stroke-linecap="round"/>';
      mouth = '<ellipse cx="150" cy="188" rx="10" ry="13" fill="#9a3412"/>';
      extra = '<text x="228" y="66" font-size="34" font-weight="900" fill="#c4b5fd">z</text>' +
              '<text x="248" y="42" font-size="24" font-weight="900" fill="#a78bfa">z</text>';
    } else if (mood === 'karleksfull') {
      eyes = '<path d="M116 128 c-6-12-26-8-26 5 0 11 14 17 26 26 12-9 26-15 26-26 0-13-20-17-26-5z" fill="#ec4899"/>' +
             '<path d="M184 128 c-6-12-26-8-26 5 0 11 14 17 26 26 12-9 26-15 26-26 0-13-20-17-26-5z" fill="#ec4899"/>';
      mouth = '<path d="M128 182 q22 20 44 0" stroke="#7c2d12" stroke-width="6" fill="none" stroke-linecap="round"/>';
      extra = '<text x="36" y="70" font-size="26">💛</text><text x="238" y="88" font-size="22">💛</text>';
    } else if (mood === 'hungrig') {
      eyes = '<circle cx="116" cy="140" r="10" fill="#431407"/><circle cx="184" cy="140" r="10" fill="#431407"/>' +
             '<circle cx="119" cy="136" r="3.5" fill="#fff"/><circle cx="187" cy="136" r="3.5" fill="#fff"/>';
      mouth = '<ellipse cx="150" cy="192" rx="17" ry="15" fill="#9a3412"/><ellipse cx="150" cy="198" rx="10" ry="7" fill="#f472b6"/>';
    } else if (mood === 'dansande') {
      eyes = '<path d="M102 146 q14-14 28 0" stroke="#7c2d12" stroke-width="6" fill="none" stroke-linecap="round"/>' +
             '<path d="M170 146 q14-14 28 0" stroke="#7c2d12" stroke-width="6" fill="none" stroke-linecap="round"/>';
      mouth = '<path d="M122 178 q28 30 56 0 q-6 26-28 26 q-22 0-28-26z" fill="#9a3412"/><ellipse cx="150" cy="196" rx="13" ry="7" fill="#f472b6"/>';
      extra = '<text x="28" y="80" font-size="28">🎵</text><text x="244" y="70" font-size="24">🎶</text>';
    } else { /* glad */
      eyes = '<g class="solle-eyes"><circle cx="116" cy="140" r="11" fill="#431407"/><circle cx="184" cy="140" r="11" fill="#431407"/>' +
             '<circle cx="120" cy="135" r="4" fill="#fff"/><circle cx="188" cy="135" r="4" fill="#fff"/></g>';
      mouth = '<path d="M126 180 q24 22 48 0" stroke="#7c2d12" stroke-width="6" fill="none" stroke-linecap="round"/>';
    }
    return '<svg viewBox="0 0 300 300" role="img" aria-label="Solle, det lilla lejonet med regnbågsman" ' +
      'class="solle-svg solle-' + mood + '" xmlns="http://www.w3.org/2000/svg">' +
      '<defs><radialGradient id="face' + uid + '" cx="42%" cy="36%" r="75%">' +
      '<stop offset="0%" stop-color="#fde68a"/><stop offset="62%" stop-color="#fbbf24"/>' +
      '<stop offset="100%" stop-color="#f59e0b"/></radialGradient></defs>' +
      '<g class="solle-mane" transform="translate(150 150) scale(' + ms + ') translate(-150 -150)">' + petals + '</g>' +
      '<circle cx="86" cy="96" r="24" fill="#f59e0b"/><circle cx="86" cy="96" r="12" fill="#fbcfe8"/>' +
      '<circle cx="214" cy="96" r="24" fill="#f59e0b"/><circle cx="214" cy="96" r="12" fill="#fbcfe8"/>' +
      '<circle cx="150" cy="152" r="82" fill="url(#face' + uid + ')"/>' +
      '<ellipse cx="150" cy="186" rx="42" ry="32" fill="#fff7ed"/>' +
      '<circle cx="94" cy="172" r="13" fill="#f9a8d4" opacity="0.75"/>' +
      '<circle cx="206" cy="172" r="13" fill="#f9a8d4" opacity="0.75"/>' +
      eyes +
      '<path d="M136 166 q14-9 28 0 q-4 13-14 13 q-10 0-14-13z" fill="#db2777"/>' +
      mouth + extra + '</svg>';
  }

  root.SolleSVG = solleSVG;
  if (typeof module !== 'undefined' && module.exports) module.exports = solleSVG;
})(typeof window !== 'undefined' ? window : globalThis);
