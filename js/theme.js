// theme colors for canvas and SVG drawing, read from the tokens in css/subpages.css (index.html on the homepage).
// tint('gold', 0.4) is the script's version of rgb(var(--gold-rgb) / 0.4). names: bg, gold, text, blue
window.tint = (() => {
  const channels = {};
  return (name, alpha) => {
    channels[name] = channels[name] || getComputedStyle(document.documentElement).getPropertyValue('--' + name + '-rgb').trim();
    return 'rgb(' + channels[name] + ' / ' + alpha + ')';
  };
})();
