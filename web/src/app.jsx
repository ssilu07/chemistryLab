
const { useState, useRef, useCallback, useEffect, useMemo } = React;

/* ═══ ANDROID BACK NAVIGATION STACK ═══ */
window._backHandlers = window._backHandlers || [];
// Last registered runs first. isRoot puts the app-level handler at the bottom, because React runs
// child effects before parent effects and it would otherwise win over open screens and modals.
window.pushBackHandler = function(fn, isRoot) {
  if (isRoot) window._backHandlers.unshift(fn);
  else window._backHandlers.push(fn);
  return function unregister() {
    var i = window._backHandlers.indexOf(fn);
    if (i >= 0) window._backHandlers.splice(i, 1);
  };
};
window.handleAndroidBack = function() {
  for (var i = window._backHandlers.length - 1; i >= 0; i--) {
    try {
      if (window._backHandlers[i]()) return true;
    } catch (e) {}
  }
  if (window.Android && typeof window.Android.exitApp === "function") {
    window.Android.exitApp();
  }
  return true;
};

/* ═══ NATIVE HAPTIC & ADMOB HELPERS ═══ */
function triggerHaptic(type) {
  try {
    var ms = 12;
    if (type === "explode") ms = 70;
    else if (type === "achievement") ms = 45;
    else if (type === "react") ms = 30;
    else if (type === "tick") ms = 10;
    if (window.Android && typeof window.Android.vibrate === "function") {
      window.Android.vibrate(ms);
    } else if (navigator.vibrate) {
      if (type === "explode") navigator.vibrate([40, 30, 60]);
      else if (type === "achievement") navigator.vibrate([30, 40, 30, 40, 50]);
      else navigator.vibrate(ms);
    }
  } catch(e) {}
}

var _lastAdTime = 0;
var _reactionsSinceAd = 0;
var _sessionStartTime = Date.now();
var _lastUserTouchTime = 0;
var _pendingInterstitialTimer = null;
try {
  window.addEventListener("pointerdown", function() { _lastUserTouchTime = Date.now(); }, { passive: true, capture: true });
  window.addEventListener("touchstart", function() { _lastUserTouchTime = Date.now(); }, { passive: true, capture: true });
} catch(e) {}

function isProUnlocked() {
  try {
    if (window._labCraftIsPro) return true;
    if (window.Android && typeof window.Android.isProUser === "function") {
      return !!window.Android.isProUser();
    }
  } catch(e) {}
  return false;
}
/* True where the user must be able to change their ad consent (EEA, UK and similar) */
function isAdPrivacyOptionsRequired() {
  try {
    return !!(window.Android && window.Android.isPrivacyOptionsRequired && window.Android.isPrivacyOptionsRequired());
  } catch(e) { return false; }
}
function preloadInterstitial() {
  if (isProUnlocked()) return;
  if (window.Android && typeof window.Android.preloadInterstitialAd === "function") {
    try {
      window.Android.preloadInterstitialAd();
    } catch(e) {}
  }
}
function isInterstitialAdReady() {
  if (isProUnlocked()) return false;
  if (window.Android && typeof window.Android.isInterstitialReady === "function") {
    try {
      return !!window.Android.isInterstitialReady();
    } catch(e) {}
  }
  return false;
}
function maybeShowInterstitial(force) {
  if (isProUnlocked()) return;
  _reactionsSinceAd++;
  var now = Date.now();
  // Preload from the 2nd qualifying milestone on, so a failed or expired load is retried.
  // The native side ignores repeat calls while loading and during its no-fill cooldown.
  if (_reactionsSinceAd >= 2 && !isInterstitialAdReady()) {
    preloadInterstitial();
  }
  var minSessionElapsed = (now - _sessionStartTime) > 25000;
  var cooldownElapsed = _lastAdTime === 0 ? minSessionElapsed : (now - _lastAdTime > 45000);
  var forceCooldownOk = _lastAdTime === 0 ? minSessionElapsed : (now - _lastAdTime > 25000);
  var shouldShow = (force && forceCooldownOk) || (_reactionsSinceAd >= 3 && cooldownElapsed);
  if (!shouldShow) return;
  if (!isInterstitialAdReady()) return;
  if (_pendingInterstitialTimer) {
    clearTimeout(_pendingInterstitialTimer);
    _pendingInterstitialTimer = null;
  }
  // Brief delay lets the user's finger lift and prevents accidental clicks on tap transitions
  var delayMs = force ? 420 : 650;
  _pendingInterstitialTimer = setTimeout(function() {
    _pendingInterstitialTimer = null;
    if (isProUnlocked()) return;
    var tNow = Date.now();
    // Skip non-forced ads if user is actively tapping/dragging right now
    if (!force && (tNow - _lastUserTouchTime) < 600) return;
    if (window.Android && typeof window.Android.showInterstitialAd === "function") {
      try {
        var shown = window.Android.showInterstitialAd();
        if (shown) {
          _lastAdTime = tNow;
          _reactionsSinceAd = 0;
        }
      } catch(e) {}
    }
  }, delayMs);
}


/* ═══ SOCIAL SHARE & SPEECH HELPERS ═══ */
function copyTextFallback(text, onSuccess) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function() {
        if (typeof onSuccess === "function") onSuccess();
      }).catch(function() {
        fallbackWithTextarea(text, onSuccess);
      });
    } else {
      fallbackWithTextarea(text, onSuccess);
    }
  } catch(e) {
    fallbackWithTextarea(text, onSuccess);
  }
}

function fallbackWithTextarea(text, onSuccess) {
  try {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    if (typeof onSuccess === "function") onSuccess();
  } catch(e){}
}

function shareToSocial(text, title, onSuccess) {
  try {
    if (window.Android && typeof window.Android.shareText === "function") {
      window.Android.shareText(text, title || "LabCraft Chemistry");
      if (typeof onSuccess === "function") onSuccess();
      return true;
    } else if (navigator.share) {
      navigator.share({
        title: title || "LabCraft Chemistry",
        text: text
      }).then(function() {
        if (typeof onSuccess === "function") onSuccess();
      }).catch(function() {
        copyTextFallback(text, onSuccess);
      });
      return true;
    } else {
      copyTextFallback(text, onSuccess);
      return true;
    }
  } catch(e) {
    copyTextFallback(text, onSuccess);
    return false;
  }
}

function shareImageToSocial(dataUrl, text, title, onSuccess) {
  try {
    // 1. Native Android Share Bridge via FileProvider
    if (window.Android && typeof window.Android.shareImage === "function") {
      window.Android.shareImage(dataUrl, text || "", title || "LabCraft Scientist ID");
      if (typeof onSuccess === "function") onSuccess();
      return true;
    }

    // 2. Web Share API Level 2 (files support)
    if (navigator.canShare && dataUrl && dataUrl.indexOf("data:image") === 0) {
      try {
        var arr = dataUrl.split(','), mime = (arr[0].match(/:(.*?);/) || [])[1] || 'image/png';
        var bstr = atob(arr[1]), n = bstr.length, u8arr = new Uint8Array(n);
        while (n--) {
          u8arr[n] = bstr.charCodeAt(n);
        }
        var file = new File([u8arr], "Scientist_ID_Badge.png", { type: mime });
        if (navigator.canShare({ files: [file] })) {
          navigator.share({
            files: [file],
            title: title || "LabCraft Mad Scientist ID",
            text: text || ""
          }).then(function() {
            if (typeof onSuccess === "function") onSuccess();
          }).catch(function() {
            downloadDataUrlAndNotify(dataUrl, text, onSuccess);
          });
          return true;
        }
      } catch(errShare) {}
    }

    // 3. Fallback: Download file & copy text
    downloadDataUrlAndNotify(dataUrl, text, onSuccess);
    return true;
  } catch(e) {
    downloadDataUrlAndNotify(dataUrl, text, onSuccess);
    return false;
  }
}

// Android WebView ignores <a download>, so save through the native bridge there.
// Returns "gallery", "shared", "downloaded" or "" when nothing worked.
function saveImageToDevice(dataUrl, fileName) {
  try {
    if (window.Android) {
      if (typeof window.Android.saveImage === "function" && window.Android.saveImage(dataUrl, fileName)) return "gallery";
      if (typeof window.Android.shareImage === "function") {
        window.Android.shareImage(dataUrl, "", fileName);
        return "shared";
      }
    }
    var a = document.createElement("a");
    a.href = dataUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return "downloaded";
  } catch (e) {
    return "";
  }
}

function downloadDataUrlAndNotify(dataUrl, text, onSuccess) {
  try {
    if (dataUrl) {
      saveImageToDevice(dataUrl, "Mad_Scientist_ID_" + Date.now() + ".png");
    }
    if (text) {
      copyTextFallback(text);
    }
    if (typeof showToast === "function") {
      showToast("🪪 ID Card Image Saved! Details copied to share.");
    }
    if (typeof onSuccess === "function") onSuccess();
  } catch(e) {
    if (typeof onSuccess === "function") onSuccess();
  }
}

function playCameraShutter() {
  try {
    var a = getAudioCtx();
    if (!a) return;
    var now = a.currentTime;
    var osc = a.createOscillator();
    var g = a.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(1400, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.05);
    g.gain.setValueAtTime(0.4, now);
    g.gain.linearRampToValueAtTime(0, now + 0.05);
    osc.connect(g);
    g.connect(a.destination);
    osc.start(now);
    osc.stop(now + 0.05);

    var osc2 = a.createOscillator();
    var g2 = a.createGain();
    osc2.type = "triangle";
    osc2.frequency.setValueAtTime(900, now + 0.06);
    osc2.frequency.exponentialRampToValueAtTime(120, now + 0.12);
    g2.gain.setValueAtTime(0.5, now + 0.06);
    g2.gain.linearRampToValueAtTime(0, now + 0.12);
    osc2.connect(g2);
    g2.connect(a.destination);
    osc2.start(now + 0.06);
    osc2.stop(now + 0.12);
  } catch(e){}
}

function speakMnemonic(text) {
  try {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'hi-IN';
      u.rate = 0.95;
      u.pitch = 1.05;
      window.speechSynthesis.speak(u);
    }
  } catch(e) {}
}


/* ═══ PERIODIC TABLE (118 elements) ═══ */
const CC = {
  "Alkali Metal": "#ff6d00", "Alkaline Earth": "#ffd600",
  "Transition Metal": "#42a5f5", "Post-Transition": "#66bb6a",
  "Metalloid": "#ab47bc", "Nonmetal": "#26c6da",
  "Halogen": "#ec407a", "Noble Gas": "#7e57c2",
  "Lanthanide": "#8d6e63", "Actinide": "#78909c",
};

const PE = [
  [1,"H","Hydrogen",1.008,"Nonmetal",1,1,"1s1",-259,-253,0.09,1766,"75% of all matter in the universe"],
  [2,"He","Helium",4.003,"Noble Gas",1,18,"1s2",-272,-269,0.18,1868,"Second most abundant element"],
  [3,"Li","Lithium",6.941,"Alkali Metal",2,1,"[He]2s1",180,1342,0.53,1817,"Lightest metal, floats on water"],
  [4,"Be","Beryllium",9.012,"Alkaline Earth",2,2,"[He]2s2",1287,2469,1.85,1798,"X-ray windows are made of Be"],
  [5,"B","Boron",10.81,"Metalloid",2,13,"[He]2s2 2p1",2076,3927,2.34,1808,"Borax used for cleaning 4000+ yrs"],
  [6,"C","Carbon",12.011,"Nonmetal",2,14,"[He]2s2 2p2",3550,4027,2.27,-1,"Diamond and graphite are pure C"],
  [7,"N","Nitrogen",14.007,"Nonmetal",2,15,"[He]2s2 2p3",-210,-196,1.25,1772,"78% of air is nitrogen"],
  [8,"O","Oxygen",15.999,"Nonmetal",2,16,"[He]2s2 2p4",-218,-183,1.43,1774,"Liquid oxygen is pale blue"],
  [9,"F","Fluorine",18.998,"Halogen",2,17,"[He]2s2 2p5",-220,-188,1.7,1886,"Most reactive element"],
  [10,"Ne","Neon",20.18,"Noble Gas",2,18,"[He]2s2 2p6",-249,-246,0.9,1898,"Neon signs glow red-orange"],
  [11,"Na","Sodium",22.99,"Alkali Metal",3,1,"[Ne]3s1",98,883,0.97,1807,"Explodes violently in water!"],
  [12,"Mg","Magnesium",24.305,"Alkaline Earth",3,2,"[Ne]3s2",650,1091,1.74,1755,"Burns with blinding white flame"],
  [13,"Al","Aluminium",26.982,"Post-Transition",3,13,"[Ne]3s2 3p1",660,2519,2.7,1825,"Once more valuable than gold"],
  [14,"Si","Silicon",28.085,"Metalloid",3,14,"[Ne]3s2 3p2",1414,3265,2.33,1824,"Computer chips - Silicon Valley"],
  [15,"P","Phosphorus",30.974,"Nonmetal",3,15,"[Ne]3s2 3p3",44,281,1.82,1669,"White P glows in the dark"],
  [16,"S","Sulfur",32.06,"Nonmetal",3,16,"[Ne]3s2 3p4",115,445,2.07,-1,"Burns with sapphire-blue flame"],
  [17,"Cl","Chlorine",35.45,"Halogen",3,17,"[Ne]3s2 3p5",-101,-34,3.21,1774,"Purifies drinking water"],
  [18,"Ar","Argon",39.948,"Noble Gas",3,18,"[Ne]3s2 3p6",-189,-186,1.78,1894,"~1% of atmosphere"],
  [19,"K","Potassium",39.098,"Alkali Metal",4,1,"[Ar]4s1",64,759,0.86,1807,"Burns in water with lilac flame!"],
  [20,"Ca","Calcium",40.078,"Alkaline Earth",4,2,"[Ar]4s2",842,1484,1.55,1808,"Essential for bones and teeth"],
  [21,"Sc","Scandium",44.956,"Transition Metal",4,3,"[Ar]3d1 4s2",1541,2836,2.99,1879,"Aerospace alloys"],
  [22,"Ti","Titanium",47.867,"Transition Metal",4,4,"[Ar]3d2 4s2",1668,3287,4.51,1791,"Strong as steel, 45% lighter"],
  [23,"V","Vanadium",50.942,"Transition Metal",4,5,"[Ar]3d3 4s2",1910,3407,6.0,1801,"Strengthens steel tools"],
  [24,"Cr","Chromium",51.996,"Transition Metal",4,6,"[Ar]3d5 4s1",1907,2671,7.15,1797,"Shiny corrosion-resistant plating"],
  [25,"Mn","Manganese",54.938,"Transition Metal",4,7,"[Ar]3d5 4s2",1246,2061,7.3,1774,"Steel and batteries"],
  [26,"Fe","Iron",55.845,"Transition Metal",4,8,"[Ar]3d6 4s2",1538,2862,7.87,-1,"Earth's core is mostly iron"],
  [27,"Co","Cobalt",58.933,"Transition Metal",4,9,"[Ar]3d7 4s2",1495,2927,8.86,1735,"Deep blue in stained glass"],
  [28,"Ni","Nickel",58.693,"Transition Metal",4,10,"[Ar]3d8 4s2",1455,2913,8.91,1751,"US nickels = 75% copper"],
  [29,"Cu","Copper",63.546,"Transition Metal",4,11,"[Ar]3d10 4s1",1085,2562,8.96,-1,"First metal worked by humans"],
  [30,"Zn","Zinc",65.38,"Transition Metal",4,12,"[Ar]3d10 4s2",420,907,7.13,1746,"Galvanization prevents rust"],
  [31,"Ga","Gallium",69.723,"Post-Transition",4,13,"[Ar]3d10 4s2 4p1",30,2204,5.91,1875,"Melts in your hand at 30°C"],
  [32,"Ge","Germanium",72.63,"Metalloid",4,14,"[Ar]3d10 4s2 4p2",938,2833,5.32,1886,"Essential for fiber optics"],
  [33,"As","Arsenic",74.922,"Metalloid",4,15,"[Ar]3d10 4s2 4p3",817,614,5.78,1250,"Historic poisonous element"],
  [34,"Se","Selenium",78.971,"Nonmetal",4,16,"[Ar]3d10 4s2 4p4",221,685,4.81,1817,"Vital for thyroid enzymes"],
  [35,"Br","Bromine",79.904,"Halogen",4,17,"[Ar]3d10 4s2 4p5",-7,59,3.12,1826,"Dense reddish-brown liquid"],
  [36,"Kr","Krypton",83.798,"Noble Gas",4,18,"[Ar]3d10 4s2 4p6",-157,-153,3.75,1898,"Named from Greek kryptos (hidden)"],
  [37,"Rb","Rubidium",85.468,"Alkali Metal",5,1,"[Kr]5s1",39,688,1.53,1861,"High-precision atomic clocks"],
  [38,"Sr","Strontium",87.62,"Alkaline Earth",5,2,"[Kr]5s2",777,1382,2.64,1790,"Gives fireworks bright red color"],
  [39,"Y","Yttrium",88.906,"Transition Metal",5,3,"[Kr]4d1 5s2",1526,3345,4.47,1794,"Used in LED phosphor"],
  [40,"Zr","Zirconium",91.224,"Transition Metal",5,4,"[Kr]4d2 5s2",1855,4409,6.52,1789,"Cubic zirconia diamond simulant"],
  [41,"Nb","Niobium",92.906,"Transition Metal",5,5,"[Kr]4d4 5s1",2477,4744,8.57,1801,"Superconducting MRI magnets"],
  [42,"Mo","Molybdenum",95.95,"Transition Metal",5,6,"[Kr]4d5 5s1",2623,4639,10.2,1781,"Essential enzyme cofactor"],
  [43,"Tc","Technetium",98,"Transition Metal",5,7,"[Kr]4d5 5s2",2157,4265,11.0,1937,"First artificial element"],
  [44,"Ru","Ruthenium",101.07,"Transition Metal",5,8,"[Kr]4d7 5s1",2334,4150,12.1,1844,"Fountain pen nib tipping"],
  [45,"Rh","Rhodium",102.91,"Transition Metal",5,9,"[Kr]4d8 5s1",1964,3695,12.4,1803,"Extremely rare precious metal"],
  [46,"Pd","Palladium",106.42,"Transition Metal",5,10,"[Kr]4d10",1555,2963,12.0,1803,"Absorbs 900x its volume in H2"],
  [47,"Ag","Silver",107.87,"Transition Metal",5,11,"[Kr]4d10 5s1",962,2162,10.5,-1,"Highest electrical conductivity"],
  [48,"Cd","Cadmium",112.41,"Transition Metal",5,12,"[Kr]4d10 5s2",321,767,8.69,1817,"Rechargeable NiCd batteries"],
  [49,"In","Indium",114.82,"Post-Transition",5,13,"[Kr]4d10 5s2 5p1",157,2072,7.31,1863,"Crucial for touchscreen ITO glass"],
  [50,"Sn","Tin",118.71,"Post-Transition",5,14,"[Kr]4d10 5s2 5p2",232,2602,7.27,-1,"Bronze Age alloy with copper"],
  [51,"Sb","Antimony",121.76,"Metalloid",5,15,"[Kr]4d10 5s2 5p3",631,1587,6.68,-1,"Used in ancient Egyptian kohl"],
  [52,"Te","Tellurium",127.6,"Metalloid",5,16,"[Kr]4d10 5s2 5p4",450,988,6.24,1783,"One of rarest stable solids"],
  [53,"I","Iodine",126.9,"Halogen",5,17,"[Kr]4d10 5s2 5p5",114,184,4.93,1811,"Turns starch deep midnight blue"],
  [54,"Xe","Xenon",131.29,"Noble Gas",5,18,"[Kr]4d10 5s2 5p6",-112,-108,5.89,1898,"Used in satellite ion thrusters"],
  [55,"Cs","Caesium",132.91,"Alkali Metal",6,1,"[Xe]6s1",28,671,1.87,1860,"Defines the official SI second"],
  [56,"Ba","Barium",137.33,"Alkaline Earth",6,2,"[Xe]6s2",727,1897,3.62,1808,"Barium swallow digestive X-rays"],
  [57,"La","Lanthanum",138.91,"Lanthanide",8,3,"[Xe]5d1 6s2",920,3464,6.15,1839,"High refractive index camera glass"],
  [58,"Ce","Cerium",140.12,"Lanthanide",8,4,"[Xe]4f1 5d1 6s2",795,3443,6.77,1803,"Catalytic converter coating"],
  [59,"Pr","Praseodymium",140.91,"Lanthanide",8,5,"[Xe]4f3 6s2",931,3520,6.77,1885,"Didymium welders protective glass"],
  [60,"Nd","Neodymium",144.24,"Lanthanide",8,6,"[Xe]4f4 6s2",1016,3074,7.01,1885,"World's strongest permanent magnets"],
  [61,"Pm","Promethium",145,"Lanthanide",8,7,"[Xe]4f5 6s2",1042,3000,7.26,1945,"Only radioactive rare-earth"],
  [62,"Sm","Samarium",150.36,"Lanthanide",8,8,"[Xe]4f6 6s2",1072,1794,7.52,1879,"High-temperature magnets"],
  [63,"Eu","Europium",151.96,"Lanthanide",8,9,"[Xe]4f7 6s2",822,1529,5.24,1901,"Euro banknotes anti-counterfeit glow"],
  [64,"Gd","Gadolinium",157.25,"Lanthanide",8,10,"[Xe]4f7 5d1 6s2",1313,3273,7.9,1880,"Standard MRI contrast agent"],
  [65,"Tb","Terbium",158.93,"Lanthanide",8,11,"[Xe]4f9 6s2",1356,3230,8.23,1843,"Vibrant green trichromatic screens"],
  [66,"Dy","Dysprosium",162.5,"Lanthanide",8,12,"[Xe]4f10 6s2",1412,2567,8.55,1886,"Nuclear reactor control rods"],
  [67,"Ho","Holmium",164.93,"Lanthanide",8,13,"[Xe]4f11 6s2",1474,2700,8.8,1878,"Highest magnetic strength of elements"],
  [68,"Er","Erbium",167.26,"Lanthanide",8,14,"[Xe]4f12 6s2",1529,2868,9.07,1842,"Subsea optical cable amplifiers"],
  [69,"Tm","Thulium",168.93,"Lanthanide",8,15,"[Xe]4f13 6s2",1545,1950,9.32,1879,"Portable field X-ray units"],
  [70,"Yb","Ytterbium",173.05,"Lanthanide",8,16,"[Xe]4f14 6s2",824,1196,6.9,1878,"Ultra-stable atomic optical clocks"],
  [71,"Lu","Lutetium",174.97,"Lanthanide",8,17,"[Xe]4f14 5d1 6s2",1663,3402,9.84,1907,"Detectors for cancer PET scans"],
  [72,"Hf","Hafnium",178.49,"Transition Metal",6,4,"[Xe]4f14 5d2 6s2",2233,4603,13.3,1923,"Nuclear submarine reactors"],
  [73,"Ta","Tantalum",180.95,"Transition Metal",6,5,"[Xe]4f14 5d3 6s2",3017,5458,16.4,1802,"Miniature smartphone capacitors"],
  [74,"W","Tungsten",183.84,"Transition Metal",6,6,"[Xe]4f14 5d4 6s2",3422,5555,19.3,1783,"Highest melting point of all metals"],
  [75,"Re","Rhenium",186.21,"Transition Metal",6,7,"[Xe]4f14 5d5 6s2",3186,5596,20.8,1925,"Jet engine combustion turbines"],
  [76,"Os","Osmium",190.23,"Transition Metal",6,8,"[Xe]4f14 5d6 6s2",3033,5012,22.59,1803,"Densest natural element on Earth"],
  [77,"Ir","Iridium",192.22,"Transition Metal",6,9,"[Xe]4f14 5d7 6s2",2446,4428,22.56,1803,"Marks dinosaur impact boundary"],
  [78,"Pt","Platinum",195.08,"Transition Metal",6,10,"[Xe]4f14 5d9 6s1",1768,3825,21.45,1735,"Crucial automotive catalyst"],
  [79,"Au","Gold",196.97,"Transition Metal",6,11,"[Xe]4f14 5d10 6s1",1064,2856,19.3,-1,"Formed in colliding neutron stars"],
  [80,"Hg","Mercury",200.59,"Transition Metal",6,12,"[Xe]4f14 5d10 6s2",-39,357,13.53,-1,"Only liquid metal at room temp"],
  [81,"Tl","Thallium",204.38,"Post-Transition",6,13,"[Xe]4f14 5d10 6s2 6p1",304,1473,11.85,1861,"Agatha Christie's poisoner poison"],
  [82,"Pb","Lead",207.2,"Post-Transition",6,14,"[Xe]4f14 5d10 6s2 6p2",327,1749,11.34,-1,"From Latin plumbum (plumbing)"],
  [83,"Bi","Bismuth",208.98,"Post-Transition",6,15,"[Xe]4f14 5d10 6s2 6p3",271,1564,9.78,1753,"Forms iridescent rainbow crystals"],
  [84,"Po","Polonium",209,"Metalloid",6,16,"[Xe]4f14 5d10 6s2 6p4",254,962,9.2,1898,"Named after Marie Curie's Poland"],
  [85,"At","Astatine",210,"Halogen",6,17,"[Xe]4f14 5d10 6s2 6p5",302,337,7.0,1940,"Less than 30 grams in entire Earth crust"],
  [86,"Rn","Radon",222,"Noble Gas",6,18,"[Xe]4f14 5d10 6s2 6p6",-71,-62,9.73,1900,"Radioactive subterranean gas"],
  [87,"Fr","Francium",223,"Alkali Metal",7,1,"[Rn]7s1",27,677,1.87,1939,"Half-life is only 22 minutes"],
  [88,"Ra","Radium",226,"Alkaline Earth",7,2,"[Rn]7s2",700,1737,5.5,1898,"Discovered by Marie & Pierre Curie"],
  [89,"Ac","Actinium",227,"Actinide",9,3,"[Rn]6d1 7s2",1050,3200,10.07,1899,"Glows with eerie blue light"],
  [90,"Th","Thorium",232.04,"Actinide",9,4,"[Rn]6d2 7s2",1750,4788,11.72,1829,"Clean alternative nuclear fuel candidate"],
  [91,"Pa","Protactinium",231.04,"Actinide",9,5,"[Rn]5f2 6d1 7s2",1572,4000,15.37,1913,"Naturally decays to actinium"],
  [92,"U","Uranium",238.03,"Actinide",9,6,"[Rn]5f3 6d1 7s2",1135,4131,18.95,1789,"1kg U yields 20,000kg coal energy"],
  [93,"Np","Neptunium",237,"Actinide",9,7,"[Rn]5f4 6d1 7s2",644,3902,20.25,1940,"Named after planet Neptune"],
  [94,"Pu","Plutonium",244,"Actinide",9,8,"[Rn]5f6 7s2",640,3228,19.84,1940,"Power source for deep space probes"],
  [95,"Am","Americium",243,"Actinide",9,9,"[Rn]5f7 7s2",1176,2011,12.0,1944,"Found in home smoke detectors"],
  [96,"Cm","Curium",247,"Actinide",9,10,"[Rn]5f7 6d1 7s2",1345,3110,13.51,1944,"Named in honor of the Curies"],
  [97,"Bk","Berkelium",247,"Actinide",9,11,"[Rn]5f9 7s2",986,2627,14.78,1949,"Synthesized at UC Berkeley"],
  [98,"Cf","Californium",251,"Actinide",9,12,"[Rn]5f10 7s2",900,1472,15.1,1950,"Used to detect gold & oil reserves"],
  [99,"Es","Einsteinium",252,"Actinide",9,13,"[Rn]5f11 7s2",860,996,8.84,1952,"Discovered in first H-bomb debris"],
  [100,"Fm","Fermium",257,"Actinide",9,14,"[Rn]5f12 7s2",1527,1800,9.7,1952,"Named for nuclear pioneer Enrico Fermi"],
  [101,"Md","Mendelevium",258,"Actinide",9,15,"[Rn]5f13 7s2",827,1100,10.3,1955,"Honors Periodic Table creator Mendeleev"],
  [102,"No","Nobelium",259,"Actinide",9,16,"[Rn]5f14 7s2",827,1100,9.9,1966,"Named in honor of Alfred Nobel"],
  [103,"Lr","Lawrencium",266,"Actinide",9,17,"[Rn]5f14 7s2 7p1",1627,3100,14.4,1961,"Named for cyclotron inventor Lawrence"],
  [104,"Rf","Rutherfordium",267,"Transition Metal",7,4,"[Rn]5f14 6d2 7s2",2100,5500,23.2,1964,"Father of nuclear physics Ernest Rutherford"],
  [105,"Db","Dubnium",268,"Transition Metal",7,5,"[Rn]",null,null,29.3,1967,"Created in Dubna nuclear research lab"],
  [106,"Sg","Seaborgium",269,"Transition Metal",7,6,"[Rn]",null,null,35.0,1974,"Named for Glenn Seaborg while alive"],
  [107,"Bh","Bohrium",270,"Transition Metal",7,7,"[Rn]",null,null,37.1,1981,"Named after atomic model pioneer Niels Bohr"],
  [108,"Hs","Hassium",277,"Transition Metal",7,8,"[Rn]",null,null,40.7,1984,"Named for German state of Hesse"],
  [109,"Mt","Meitnerium",278,"Transition Metal",7,9,"[Rn]",null,null,37.4,1982,"Named after nuclear physicist Lise Meitner"],
  [110,"Ds","Darmstadtium",281,"Transition Metal",7,10,"[Rn]",null,null,34.8,1994,"Created in Darmstadt, Germany"],
  [111,"Rg","Roentgenium",282,"Transition Metal",7,11,"[Rn]",null,null,28.7,1994,"Named after X-ray discoverer Roentgen"],
  [112,"Cn","Copernicium",285,"Transition Metal",7,12,"[Rn]",null,null,14.0,1996,"Named after astronomer Nicolaus Copernicus"],
  [113,"Nh","Nihonium",286,"Post-Transition",7,13,"[Rn]",null,null,16.0,2003,"First element discovered in Asia (Japan)"],
  [114,"Fl","Flerovium",289,"Post-Transition",7,14,"[Rn]",null,null,14.0,1998,"Superheavy element near island of stability"],
  [115,"Mc","Moscovium",290,"Post-Transition",7,15,"[Rn]",null,null,13.5,2003,"Named for Moscow region"],
  [116,"Lv","Livermorium",293,"Post-Transition",7,16,"[Rn]",null,null,12.9,2000,"Named for Lawrence Livermore National Lab"],
  [117,"Ts","Tennessine",294,"Halogen",7,17,"[Rn]",null,null,7.2,2010,"Superheavy synthetic halogen"],
  [118,"Og","Oganesson",294,"Noble Gas",7,18,"[Rn]",null,null,5.0,2002,"Heaviest element on the periodic table"],
];

var PROP_DATA = {
  1:[2.20,25,1312], 2:[null,31,2372],
  3:[0.98,145,520], 4:[1.57,105,899], 5:[2.04,85,801], 6:[2.55,70,1086], 7:[3.04,65,1402], 8:[3.44,60,1314], 9:[3.98,50,1681], 10:[null,38,2081],
  11:[0.93,180,496], 12:[1.31,150,738], 13:[1.61,125,578], 14:[1.90,110,786], 15:[2.19,100,1012], 16:[2.58,100,1000], 17:[3.16,100,1251], 18:[null,71,1521],
  19:[0.82,220,419], 20:[1.00,180,590], 21:[1.36,160,633], 22:[1.54,140,659], 23:[1.63,135,651], 24:[1.66,140,653], 25:[1.55,140,717], 26:[1.83,140,762], 27:[1.88,135,760], 28:[1.91,135,737], 29:[1.90,135,745], 30:[1.65,135,906], 31:[1.81,130,579], 32:[2.01,125,762], 33:[2.18,115,947], 34:[2.55,115,941], 35:[2.96,115,1140], 36:[3.00,88,1351],
  37:[0.82,235,403], 38:[0.95,200,549], 39:[1.22,180,600], 40:[1.33,155,640], 41:[1.60,145,652], 42:[2.16,145,684], 43:[1.90,135,702], 44:[2.20,130,710], 45:[2.28,135,720], 46:[2.20,140,804], 47:[1.93,160,731], 48:[1.69,155,868], 49:[1.78,155,558], 50:[1.96,145,709], 51:[2.05,145,834], 52:[2.10,140,869], 53:[2.66,140,1008], 54:[2.60,108,1170],
  55:[0.79,260,376], 56:[0.89,215,503], 57:[1.10,195,538], 58:[1.12,185,534], 59:[1.13,185,527], 60:[1.14,185,533], 61:[1.13,185,540], 62:[1.17,185,545], 63:[1.20,185,547], 64:[1.20,180,593], 65:[1.10,175,566], 66:[1.22,175,573], 67:[1.23,175,581], 68:[1.24,175,589], 69:[1.25,175,597], 70:[1.10,175,603], 71:[1.27,175,524],
  72:[1.30,155,659], 73:[1.50,145,761], 74:[2.36,135,770], 75:[1.90,135,760], 76:[2.20,130,840], 77:[2.20,135,880], 78:[2.28,135,870], 79:[2.54,135,890], 80:[2.00,150,1007], 81:[1.62,190,589], 82:[2.33,180,716], 83:[2.02,160,703], 84:[2.00,190,812], 85:[2.20,null,899], 86:[null,120,1037],
  87:[0.70,260,380], 88:[0.90,215,509], 89:[1.10,195,499], 90:[1.30,180,587], 91:[1.50,180,568], 92:[1.38,175,597], 93:[1.36,175,604], 94:[1.28,175,584], 95:[1.30,175,578], 96:[1.30,null,581], 97:[1.30,null,601], 98:[1.30,null,608], 99:[1.30,null,619], 100:[1.30,null,627], 101:[1.30,null,635], 102:[1.30,null,642], 103:[1.30,null,478]
};

const EL = PE.map(function(e) {
  var p = PROP_DATA[e[0]] || [null,null,null];
  return { n:e[0], s:e[1], name:e[2], m:e[3], cat:e[4], row:e[5], col:e[6], config:e[7], mp:e[8], bp:e[9], d:e[10], disc:e[11], fact:e[12], en:p[0], ar:p[1], ie:p[2] };
});

var COLOR_PROPS = {
  category: { label:"Category" },
  en: { label:"Electronegativity", get:function(e){return e.en}, min:0.7, max:4.0, unit:"" },
  ar: { label:"Atomic Radius",     get:function(e){return e.ar}, min:25,  max:260, unit:" pm" },
  ie: { label:"Ionization Energy", get:function(e){return e.ie}, min:370, max:2400, unit:" kJ/mol" },
  mp: { label:"Melting Point",     get:function(e){return e.mp!=null&&e.mp!==-1?e.mp:null}, min:-272, max:3550, unit:"°C" },
  bp: { label:"Boiling Point",     get:function(e){return e.bp!=null&&e.bp!==-1?e.bp:null}, min:-269, max:5600, unit:"°C" },
  d:  { label:"Density",           get:function(e){return e.d}, min:0.08, max:23, unit:" g/cm³" },
  m:  { label:"Atomic Mass",       get:function(e){return e.m}, min:1, max:294, unit:" u" },
};

function heatColor(v, min, max) {
  if (v == null || isNaN(v)) return "#3a3a3a";
  var t = (v - min) / (max - min);
  t = Math.max(0, Math.min(1, t));
  var h = 240 * (1 - t);
  return "hsl(" + h + ",75%,50%)";
}

/* ═══ LAB ITEMS (32 items) ═══ */
const ITEMS = [
  { id:"hcl",name:"HCl",label:"Hydrochloric Acid",color:"#ff5252",icon:"\u{1F9EA}",tag:"Acid" },
  { id:"h2so4",name:"H\u2082SO\u2084",label:"Sulfuric Acid",color:"#ff1744",icon:"\u2697\uFE0F",tag:"Acid" },
  { id:"vinegar",name:"CH\u2083COOH",label:"Vinegar",color:"#ffeb3b",icon:"\u{1FAD7}",tag:"Acid" },
  { id:"hno3",name:"HNO\u2083",label:"Nitric Acid",color:"#ff6e40",icon:"\u{1F536}",tag:"Acid" },
  { id:"naoh",name:"NaOH",label:"Sodium Hydroxide",color:"#448aff",icon:"\u{1F9EB}",tag:"Base" },
  { id:"baking_soda",name:"NaHCO\u2083",label:"Baking Soda",color:"#e0e0e0",icon:"\u{1F9C2}",tag:"Base" },
  { id:"ca_oh_2",name:"Ca(OH)\u2082",label:"Lime Water",color:"#b0bec5",icon:"\u{1F95B}",tag:"Base" },
  { id:"nh3",name:"NH\u2083",label:"Ammonia Solution",color:"#80d8ff",icon:"\u{1F4A8}",tag:"Base" },
  { id:"nh4cl",name:"NH\u2084Cl",label:"Ammonium Chloride",color:"#4dd0e1",icon:"\u2744\uFE0F",tag:"Salt" },
  { id:"nacl",name:"NaCl",label:"Table Salt",color:"#fafafa",icon:"\u{1F9CA}",tag:"Salt" },
  { id:"ki",name:"KI",label:"Potassium Iodide",color:"#fff59d",icon:"\u{1F9C2}",tag:"Salt" },
  { id:"pb_no3_2",name:"Pb(NO\u2083)\u2082",label:"Lead Nitrate",color:"#cfd8dc",icon:"\u{1F9EA}",tag:"Salt" },
  { id:"cuso4",name:"CuSO\u2084",label:"Copper Sulfate",color:"#2196f3",icon:"\u{1F48E}",tag:"Salt" },
  { id:"agno3",name:"AgNO\u2083",label:"Silver Nitrate",color:"#78909c",icon:"\u{1F4BF}",tag:"Salt" },
  { id:"kmno4",name:"KMnO\u2084",label:"Potassium Permanganate",color:"#9c27b0",icon:"\u{1F7E3}",tag:"Salt" },
  { id:"caco3",name:"CaCO\u2083",label:"Limestone / Chalk",color:"#eceff1",icon:"\u{1FAA8}",tag:"Salt" },
  { id:"na",name:"Na",label:"Sodium Metal",color:"#bdbdbd",icon:"\u{1FAA8}",tag:"Metal" },
  { id:"k",name:"K",label:"Potassium Metal",color:"#b388ff",icon:"\u26A1",tag:"Metal" },
  { id:"fe",name:"Fe",label:"Iron Nail",color:"#8d6e63",icon:"\u{1F529}",tag:"Metal" },
  { id:"zn",name:"Zn",label:"Zinc",color:"#90a4ae",icon:"\u2699\uFE0F",tag:"Metal" },
  { id:"mg",name:"Mg",label:"Magnesium",color:"#cfd8dc",icon:"\u{1FA84}",tag:"Metal" },
  { id:"cu",name:"Cu",label:"Copper Wire",color:"#ef6c00",icon:"\u{1F50C}",tag:"Metal" },
  { id:"c",name:"C",label:"Charcoal / Carbon",color:"#616161",icon:"\u2B1B",tag:"Other" },
  { id:"s",name:"S",label:"Sulfur Powder",color:"#ffd600",icon:"\u{1F7E1}",tag:"Other" },
  { id:"h2o",name:"H\u2082O",label:"Water",color:"#40c4ff",icon:"\u{1F4A7}",tag:"Solvent" },
  { id:"co2",name:"CO\u2082",label:"Carbon Dioxide",color:"#90a4ae",icon:"\u{1F4AD}",tag:"Gas" },
  { id:"o2",name:"O\u2082",label:"Oxygen",color:"#69f0ae",icon:"\u{1FAC1}",tag:"Gas" },
  { id:"phenol",name:"Phenolphthalein",label:"Indicator",color:"#ea80fc",icon:"\u{1FA77}",tag:"Indicator" },
  { id:"litmus",name:"Litmus",label:"Litmus Paper",color:"#ce93d8",icon:"\u{1F4C4}",tag:"Indicator" },
  { id:"starch",name:"Starch",label:"Starch Solution",color:"#e1bee7",icon:"\u{1F33E}",tag:"Indicator" },
  { id:"h2o2",name:"H\u2082O\u2082",label:"Hydrogen Peroxide",color:"#80deea",icon:"\u{1FAE7}",tag:"Other" },
  { id:"mno2",name:"MnO\u2082",label:"Manganese Dioxide",color:"#424242",icon:"\u2B1B",tag:"Other" },
  { id:"al",name:"Al",label:"Aluminium Powder",color:"#b0bec5",icon:"\u2699\uFE0F",tag:"Metal" },
  { id:"fe2o3",name:"Fe\u2082O\u2083",label:"Iron(III) Oxide",color:"#a1887f",icon:"\u{1F9F1}",tag:"Salt" },
  { id:"kno3",name:"KNO\u2083",label:"Potassium Nitrate",color:"#e0e0e0",icon:"\u{1F9C2}",tag:"Salt" },
  { id:"i2",name:"I\u2082",label:"Iodine Crystals",color:"#ba68c8",icon:"\u{1F7E3}",tag:"Other" },
  { id:"luminol",name:"Luminol",label:"Luminol Solution",color:"#00e5ff",icon:"\u2728",tag:"Indicator" },
  { id:"dish_soap",name:"Soap",label:"Dish Soap",color:"#ff4081",icon:"\u{1F9FC}",tag:"Other" },
];

const LTAGS = ["All","Acid","Base","Metal","Salt","Solvent","Gas","Indicator","Other"];

/* ═══ EXPANDED CHEMICAL REACTIONS (44 reactions) ═══ */
const RXN = [
  { r:["hcl","naoh"],name:"Acid-Base Neutralization",eq:"HCl + NaOH -> NaCl + H2O",type:"neutralization",anim:"fizz",color:"#80deea",explain:"H+ meets OH- forming water + salt.",fact:"Antacids neutralize stomach HCl.",score:95,pH:7,temp:"exo",speed:"fast",safety:"Corrosive chemicals." },
  { r:["h2so4","naoh"],name:"H2SO4 + NaOH",eq:"H2SO4 + 2NaOH -> Na2SO4 + 2H2O",type:"neutralization",anim:"fizz",color:"#64b5f6",explain:"Diprotic acid needs 2 NaOH.",fact:"200M+ tonnes H2SO4 produced yearly!",score:92,pH:7,temp:"exo",speed:"fast",safety:"Causes severe burns." },
  { r:["vinegar","naoh"],name:"Vinegar + NaOH",eq:"CH3COOH + NaOH -> CH3COONa + H2O",type:"neutralization",anim:"fizz",color:"#a5d6a7",explain:"Weak acid makes sodium acetate.",fact:"Sodium acetate = hot ice!",score:85,pH:7,temp:"exo",speed:"medium",safety:"Safe reaction." },
  { r:["hcl","ca_oh_2"],name:"Acid + Lime Water",eq:"2HCl + Ca(OH)2 -> CaCl2 + 2H2O",type:"neutralization",anim:"fizz",color:"#e0e0e0",explain:"Makes road salt CaCl2.",fact:"Lime water turns milky with CO2.",score:88,pH:7,temp:"exo",speed:"medium",safety:"Gloves recommended." },
  { r:["hno3","naoh"],name:"HNO3 + NaOH",eq:"HNO3 + NaOH -> NaNO3 + H2O",type:"neutralization",anim:"fizz",color:"#ffab91",explain:"Makes fertilizer NaNO3.",fact:"NaNO3 was mined for gunpowder.",score:86,pH:7,temp:"exo",speed:"fast",safety:"HNO3 stains skin yellow." },
  { r:["vinegar","baking_soda"],name:"Volcano Reaction!",eq:"CH3COOH + NaHCO3 -> CH3COONa + H2O + CO2",type:"gas_evolution",anim:"explode",color:"#fff59d",explain:"Classic CO2 eruption!",fact:"Baking powder makes cakes rise this way!",score:100,pH:5.5,temp:"endo",speed:"fast",safety:"Safe for beginners!" },
  { r:["hcl","baking_soda"],name:"HCl + Baking Soda",eq:"HCl + NaHCO3 -> NaCl + H2O + CO2",type:"gas_evolution",anim:"explode",color:"#ffcc80",explain:"Stronger acid = more vigorous fizz.",fact:"Fire extinguishers use this reaction.",score:90,pH:4,temp:"exo",speed:"fast",safety:"HCl fumes irritating." },
  { r:["na","h2o"],name:"Sodium + Water BOOM",eq:"2Na + 2H2O -> 2NaOH + H2 + fire",type:"violent",anim:"explode",color:"#ff9100",explain:"Sodium explodes in water!",fact:"Cesium is even more violent!",score:92,pH:14,temp:"exo",speed:"instant",safety:"EXPLOSION RISK! Teacher demo only!" },
  { r:["k","h2o"],name:"Potassium Lilac Explosion!",eq:"2K + 2H2O -> 2KOH + H2 + lilac fire",type:"violent",anim:"explode",color:"#d500f9",score:97,pH:14,temp:"exo",speed:"instant",explain:"Potassium reacts with explosive violence, igniting hydrogen with its signature purple flame!",fact:"Potassium burns hotter and faster than sodium!",safety:"EXTREME EXPLOSION RISK!" },
  { r:["mg","h2o"],name:"Mg + Water",eq:"Mg + 2H2O -> Mg(OH)2 + H2",type:"gas_evolution",anim:"fizz",color:"#b0bec5",explain:"Slow in cold water. Makes milk of magnesia.",fact:"Mg + steam = blinding flame!",score:78,pH:10,temp:"exo",speed:"slow",safety:"Safe with cold water." },
  { r:["hcl","zn"],name:"Zinc + HCl",eq:"Zn + 2HCl -> ZnCl2 + H2",type:"gas_evolution",anim:"fizz",color:"#b0bec5",explain:"Classic H2 gas collection.",fact:"Zinc galvanization prevents rust.",score:88,pH:5,temp:"exo",speed:"medium",safety:"H2 is flammable!" },
  { r:["hcl","mg"],name:"Mg + HCl Fast!",eq:"Mg + 2HCl -> MgCl2 + H2",type:"gas_evolution",anim:"explode",color:"#e0e0e0",explain:"Very fast and exothermic!",fact:"Old camera flash = burning Mg!",score:93,pH:5,temp:"exo",speed:"fast",safety:"Don't lean over the beaker!" },
  { r:["hcl","fe"],name:"Iron + HCl",eq:"Fe + 2HCl -> FeCl2 + H2",type:"gas_evolution",anim:"fizz",color:"#a5d6a7",explain:"Slow reaction. Pale green solution.",fact:"FeCl2 turns brown in air.",score:82,pH:5,temp:"exo",speed:"slow",safety:"Safe but slow." },
  { r:["hcl","na"],name:"HCl + Sodium",eq:"2HCl + 2Na -> 2NaCl + H2",type:"violent",anim:"explode",color:"#ffcc02",explain:"Extremely vigorous reaction!",fact:"Pop test confirms H2 gas.",score:90,pH:7,temp:"exo",speed:"instant",safety:"DANGEROUS! Teacher only!" },
  { r:["h2so4","zn"],name:"Zn + H2SO4",eq:"Zn + H2SO4 -> ZnSO4 + H2",type:"gas_evolution",anim:"fizz",color:"#90caf9",explain:"Zinc + dilute sulfuric acid.",fact:"10°C rise doubles reaction rate!",score:85,pH:5,temp:"exo",speed:"medium",safety:"Dilute acid only." },
  { r:["h2so4","mg"],name:"Mg + H2SO4",eq:"Mg + H2SO4 -> MgSO4 + H2",type:"gas_evolution",anim:"explode",color:"#f5f5f5",explain:"Makes Epsom salt (MgSO4)!",fact:"Epsom bath salts = MgSO4!",score:90,pH:6,temp:"exo",speed:"fast",safety:"Gets hot!" },
  { r:["cuso4","fe"],name:"Fe Displaces Cu",eq:"CuSO4 + Fe -> FeSO4 + Cu",type:"displacement",anim:"fizz",color:"#ef6c00",explain:"Blue to green. Copper coats nail.",fact:"Historical copper extraction.",score:88,pH:4,temp:"exo",speed:"slow",safety:"CuSO4 is toxic." },
  { r:["cuso4","zn"],name:"Zn Displaces Cu",eq:"CuSO4 + Zn -> ZnSO4 + Cu",type:"displacement",anim:"fizz",color:"#e65100",explain:"Blue to colorless. Cu deposits.",fact:"Reactivity series: Zn > Fe > Cu.",score:90,pH:4,temp:"exo",speed:"medium",safety:"Handle carefully." },
  { r:["cuso4","mg"],name:"Mg Displaces Cu!",eq:"CuSO4 + Mg -> MgSO4 + Cu",type:"displacement",anim:"explode",color:"#ff6e40",explain:"Big reactivity gap = vigorous!",fact:"Bigger gap = more violent!",score:95,pH:5,temp:"exo",speed:"fast",safety:"Very exothermic!" },
  { r:["agno3","fe"],name:"Fe Displaces Ag",eq:"2AgNO3 + Fe -> Fe(NO3)2 + 2Ag",type:"displacement",anim:"fizz",color:"#9e9e9e",explain:"Silver tree grows on nail!",fact:"AgNO3 stains skin black!",score:87,pH:5,temp:"exo",speed:"slow",safety:"AgNO3 stains permanently!" },
  { r:["cu","agno3"],name:"Silver Tree (Cu + AgNO3)",eq:"Cu + 2AgNO3 -> Cu(NO3)2 + 2Ag",type:"displacement",anim:"fizz",color:"#29b6f6",score:94,pH:5,temp:"exo",speed:"slow",explain:"Glittering silver crystals grow on copper wire while solution turns royal blue!",fact:"Called Diana's Tree by ancient alchemists.",safety:"Silver nitrate stains skin." },
  { r:["cu","hno3"],name:"Toxic Brown NO2 Gas!",eq:"Cu + 4HNO3 -> Cu(NO3)2 + 2NO2 + 2H2O",type:"gas_evolution",anim:"explode",color:"#e65100",score:95,pH:1,temp:"exo",speed:"fast",explain:"Copper dissolves in HNO3 emitting choking red-brown nitrogen dioxide gas!",fact:"NO2 is a major cause of urban photochemical smog.",safety:"CHOKING TOXIC FUMES! Fume hood required." },
  { r:["caco3","hcl"],name:"Limestone Fizz",eq:"CaCO3 + 2HCl -> CaCl2 + H2O + CO2",type:"gas_evolution",anim:"fizz",color:"#cfd8dc",score:90,pH:4,temp:"exo",speed:"fast",explain:"Acid rapidly dissolves calcium carbonate creating lively effervescence of CO2 bubbles.",fact:"Acid rain erodes historic marble statues through this exact reaction.",safety:"Eye protection." },
  { r:["caco3","vinegar"],name:"Chalk & Vinegar",eq:"CaCO3 + 2CH3COOH -> (CH3COO)2Ca + H2O + CO2",type:"gas_evolution",anim:"fizz",color:"#e0e0e0",score:84,pH:5,temp:"endo",speed:"medium",explain:"Weak acetic acid slowly breaks down eggshells and chalk producing carbon dioxide.",fact:"Soaking an egg in vinegar makes a translucent bouncy naked egg!",safety:"Safe home science." },
  { r:["ki","pb_no3_2"],name:"Golden Rain (Lead Iodide)!",eq:"Pb(NO3)2 + 2KI -> PbI2 + 2KNO3",type:"precipitation",anim:"fizz",color:"#ffd600",score:98,pH:6,temp:"neutral",speed:"instant",explain:"Dazzling golden-yellow precipitate of lead iodide forms instantaneously!",fact:"Cooling hot saturated PbI2 produces glittering golden hexagonal crystal flakes!",safety:"Lead compounds are toxic. Do not ingest." },
  { r:["hcl","nh3"],name:"Dense White Smoke (NH4Cl)",eq:"NH3 + HCl -> NH4Cl (dense white smoke)",type:"gas_evolution",anim:"fizz",color:"#f5f5f5",score:95,pH:5,temp:"exo",speed:"instant",explain:"Vapors of ammonia and hydrochloric acid collide in air to form dense white smoke of micro-salt crystals!",fact:"Frequently used in theatrical smoke and military smoke screens.",safety:"Pungent choking fumes." },
  { r:["fe","s"],needsHeat:true,name:"Iron Sulfide Synthesis",eq:"Fe + S -[heat]-> FeS",type:"synthesis",anim:"explode",color:"#ffab00",score:92,pH:7,temp:"exo",speed:"fast",explain:"Strong heating causes iron and sulfur to glow red hot, forming black non-magnetic Iron(II) sulfide!",fact:"Classic demo illustrating the difference between a mixture and a chemical compound.",safety:"Glows red hot. Ventilate sulfur fumes." },
  { r:["cu","s"],needsHeat:true,name:"Copper Sulfide Synthesis",eq:"2Cu + S -[heat]-> Cu2S",type:"synthesis",anim:"fizz",color:"#37474f",score:86,pH:7,temp:"exo",speed:"medium",explain:"Red-hot copper combines with sulfur vapor creating black copper(I) sulfide.",fact:"Known as chalcocite, an important copper ore.",safety:"Burner required." },
  { r:["c","o2"],needsHeat:true,name:"Charcoal Combustion",eq:"C + O2 -[heat]-> CO2 + heat",type:"combustion",anim:"explode",color:"#ff6f00",score:88,pH:null,temp:"exo",speed:"fast",explain:"Charcoal glowing red hot flares into a brilliant orange-white flame in pure oxygen.",fact:"Pure oxygen speeds up charcoal burning over 5x faster than in air.",safety:"High temperature fire." },
  { r:["s","o2"],needsHeat:true,name:"Sulfur Blue Flame",eq:"S + O2 -[heat]-> SO2 + blue flame",type:"combustion",anim:"fizz",color:"#2979ff",score:91,pH:null,temp:"exo",speed:"fast",explain:"Sulfur melts and burns in oxygen with an ethereal sapphire-blue flame forming sulfur dioxide.",fact:"Referred to as 'burning brimstone' in historical texts.",safety:"SO2 gas is suffocating and irritating." },
  { r:["cu","o2"],needsHeat:true,name:"Copper Black Oxidation",eq:"2Cu + O2 -[heat]-> 2CuO",type:"combustion",anim:"fizz",color:"#212121",score:83,pH:null,temp:"exo",speed:"slow",explain:"Heating shiny copper wire in oxygen forms a velvety black crust of copper(II) oxide.",fact:"CuO is used as a p-type semiconductor and ceramic glaze.",safety:"Hot wire." },
  { r:["cuso4","naoh"],name:"Blue Jelly Precipitate!",eq:"CuSO4 + 2NaOH -> Cu(OH)2 + Na2SO4",type:"precipitation",anim:"fizz",color:"#26c6da",explain:"Beautiful light blue jelly precipitate.",fact:"Used as Bordeaux mixture fungicide since 1885!",score:85,pH:10,temp:"neutral",speed:"instant",safety:"Cu compounds toxic." },
  { r:["agno3","nacl"],name:"White Curdy Precipitate",eq:"AgNO3 + NaCl -> AgCl + NaNO3",type:"precipitation",anim:"fizz",color:"#fafafa",explain:"Classic analytical test for chloride ions.",fact:"AgCl turns purple in sunlight due to metallic silver formation!",score:88,pH:7,temp:"neutral",speed:"instant",safety:"AgNO3 corrosive." },
  { r:["ki","agno3"],name:"Pale Yellow Silver Iodide",eq:"AgNO3 + KI -> AgI + KNO3",type:"precipitation",anim:"fizz",color:"#fff176",score:87,pH:7,temp:"neutral",speed:"instant",explain:"Immediate formation of pale-yellow silver iodide precipitate.",fact:"Silver iodide crystals are seeded into clouds to induce artificial rainfall!",safety:"Stains skin." },
  { r:["co2","ca_oh_2"],name:"Lime Water CO2 Test",eq:"CO2 + Ca(OH)2 -> CaCO3 + H2O",type:"precipitation",anim:"fizz",color:"#e0e0e0",explain:"Milky white cloudiness proves carbon dioxide!",fact:"Excess CO2 dissolves the cloudiness forming clear calcium bicarbonate.",score:94,pH:8,temp:"neutral",speed:"medium",safety:"Safe experiment." },
  { r:["naoh","phenol"],name:"Base Turns Pink!",eq:"Phenolphthalein turns PINK in base",type:"indicator",anim:"fizz",color:"#ff1493",explain:"Deprotonation alters electronic conjugation making it magenta pink!",fact:"Used as disappearing ink with volatile ammonia.",score:82,pH:13,temp:"neutral",speed:"instant",safety:"Safe." },
  { r:["nh3","phenol"],name:"Ammonia Turns Pink",eq:"NH3 + Phenolphthalein -> Vivid Pink",type:"indicator",anim:"fizz",color:"#f50057",score:83,pH:11,temp:"neutral",speed:"instant",explain:"Ammonium hydroxide solution turns indicator bright fuchsia pink.",fact:"Fades back to colorless as ammonia evaporates into air!",safety:"Pungent smell." },
  { r:["hcl","phenol"],name:"Acid + Indicator",eq:"Phenolphthalein stays COLORLESS",type:"indicator",anim:"fizz",color:"#ffebee",explain:"Remains colorless in acidic solutions below pH 8.2.",fact:"Universal indicator shows a continuous rainbow spectrum.",score:75,pH:1,temp:"neutral",speed:"instant",safety:"Safe." },
  { r:["hcl","litmus"],name:"Acid Turns Red",eq:"Litmus turns RED in acid",type:"indicator",anim:"fizz",color:"#ef5350",explain:"Historic chemical test used since Middle Ages!",fact:"The phrase 'litmus test' comes directly from this chemical reaction.",score:78,pH:1,temp:"neutral",speed:"instant",safety:"Safe." },
  { r:["naoh","litmus"],name:"Base Turns Blue",eq:"Litmus turns BLUE in base",type:"indicator",anim:"fizz",color:"#2979ff",explain:"Red litmus turns blue in alkaline solution.",fact:"Natural litmus dye is extracted from Roccella tinctoria lichens.",score:78,pH:13,temp:"neutral",speed:"instant",safety:"Safe." },
    { r:["h2o2","mno2"],name:"Elephant Toothpaste (MnO2) 🐘",eq:"2H2O2 -[MnO2]-> 2H2O + O2 + steamy foam",type:"mega_fx",anim:"elephant_foam",color:"#00e5ff",explain:"Manganese dioxide violently accelerates peroxide decomposition into a towering volcanic foam eruption!",fact:"Rocket turbopumps use concentrated peroxide decomposition for instantaneous startup power!",score:100,pH:7,temp:"exo",speed:"instant",safety:"Steam & high heat." },
  { r:["h2o2","ki"],name:"Elephant Toothpaste (Iodide Catalyst) 🐘",eq:"2H2O2 -[KI catalyst]-> 2H2O + O2 + steamy foam",type:"mega_fx",anim:"elephant_foam",color:"#ffd54f",score:100,pH:7,temp:"exo",speed:"instant",explain:"Potassium iodide acts as a rapid homogeneous catalyst, releasing volcanic geysers of hot oxygen-rich foam!",fact:"The reaction produces hot water vapor and oxygen, colored yellow by temporary iodine intermediates.",safety:"Exothermic steam and foam." },
  { r:["h2o2","dish_soap"],name:"Peroxide Soapy Mixture",eq:"H2O2 + Surfactant -> Oxygen Foam Precursor",type:"mixing",anim:"fizz",color:"#ff80ab",score:75,pH:7,temp:"neutral",speed:"slow",explain:"Surfactant traps rapidly evolving oxygen gas bubbles into dense micro-foams.",fact:"Without soap, peroxide decomposition only produces an invisible jet of hot steam!",safety:"Safe mixture." },
  { r:["luminol","h2o2"],name:"Luminol Blue Chemiluminescence ✨",eq:"C8H7N3O2 + 2H2O2 + 2OH- -> C8H5NO4(2-) + N2 + 4H2O + Light (425nm)",type:"mega_fx",anim:"luminol_glow",color:"#00e5ff",score:100,pH:11,temp:"neutral",speed:"instant",explain:"Oxidation of luminol excites electrons, emitting an eerie cold neon-blue glow (425nm) without producing heat!",fact:"Forensic detectives and CSI investigators spray luminol in dark rooms to detect invisible traces of blood iron!",safety:"Mild irritant." },
  { r:["luminol","kmno4"],name:"Luminol Permanganate Flare ✨",eq:"Luminol + KMnO4 -> Blue Chemiluminescent Flash",type:"mega_fx",anim:"luminol_glow",color:"#00e5ff",score:98,pH:10,temp:"neutral",speed:"instant",explain:"Potassium permanganate serves as an intense oxidizing agent, triggering an instantaneous brilliant neon-blue glow!",fact:"Chemiluminescence is the chemical generation of light without heat, 100% quantum efficiency!",safety:"Stains skin." },
  { r:["kmno4","h2o"],name:"Purple Dissolution",eq:"KMnO4 dissolves to purple ions",type:"dissolving",anim:"fizz",color:"#9c27b0",explain:"Intense purple color from permanganate ions.",fact:"Dilute solution was used historically to disinfect wounds and purify well water.",score:80,pH:7,temp:"neutral",speed:"medium",safety:"Stains skin and glassware." },
  { r:["mg","o2"],needsHeat:true,name:"Mg Ribbon Burning!",eq:"2Mg + O2 -[heat]-> 2MgO + intense white light",type:"combustion",anim:"explode",color:"#ffffff",explain:"Blinding white flash produces fluffy white magnesium oxide powder!",fact:"Old camera photoflashes and naval distress flares used burning magnesium.",score:94,pH:null,temp:"exo",speed:"instant",safety:"BLINDING! Never look directly at the flame." },
  { r:["nh4cl","ca_oh_2"],name:"Endothermic Ice Cold!",eq:"2NH4Cl + Ca(OH)2 -> CaCl2 + 2NH3 + 2H2O",type:"endothermic",anim:"fizz",color:"#80cbc4",explain:"Temperature plunges below freezing while ammonia is released!",fact:"Commercial instant ice packs for athletes rely on endothermic dissolution.",score:91,pH:11,temp:"endo",speed:"medium",safety:"NH3 is pungent. Ventilate room!" },
  { r:["al","fe2o3"],needsHeat:true,name:"Thermite Reaction (2500°C)!",eq:"2Al + Fe2O3 -[heat]-> Al2O3 + 2Fe (molten)",type:"violent",anim:"explode",color:"#ff3d00",score:100,pH:null,temp:"exo",speed:"instant",explain:"Blinding 2500°C pyrotechnic reaction producing glowing molten iron! Used for in-situ welding of railway tracks.",fact:"Thermite burns so hot it melts through solid steel engine blocks and burns underwater!",safety:"EXTREME HEAT & SPLATTER RISK! Demo only." },
  { r:["c","kno3"],needsHeat:true,name:"Gunpowder Deflagration!",eq:"2KNO3 + 3C + S -[heat]-> K2S + N2 + 3CO2",type:"combustion",anim:"explode",color:"#ff6d00",score:98,pH:null,temp:"exo",speed:"instant",explain:"Saltpeter accelerates carbon combustion creating instantaneous gas volume expansion and dense smoke.",fact:"Discovered accidentally by 9th-century Chinese Taoist alchemists attempting to brew an immortality potion.",safety:"Deflagration explosion hazard." },
  { r:["i2","starch"],name:"Iodine-Starch Complex",eq:"I2 + Amylose -> Deep Midnight Blue Complex",type:"indicator",anim:"fizz",color:"#1a237e",score:92,pH:7,temp:"neutral",speed:"instant",explain:"Linear polyiodide chains (I3- and I5-) slip inside the helical structure of amylose, producing an intense navy blue color!",fact:"The universal bio-test used by scientists and detectives to verify starch in food samples.",safety:"Iodine stains skin and textiles." },
  { r:["al","hcl"],name:"Aluminium in Acid",eq:"2Al + 6HCl -> 2AlCl3 + 3H2 (flammable)",type:"gas_evolution",anim:"explode",color:"#cfd8dc",score:93,pH:3,temp:"exo",speed:"fast",explain:"Hydrochloric acid strips away the protective oxide layer, triggering vigorous bubbling of explosive hydrogen gas!",fact:"Aluminium is so reactive it would decompose in air if not for a 4-nanometer self-healing oxide layer.",safety:"H2 is explosive! Keep away from open flames." },
  { r:["al","naoh"],name:"Aluminium Amphoteric Dissolution",eq:"2Al + 2NaOH + 6H2O -> 2Na[Al(OH)4] + 3H2",type:"gas_evolution",anim:"fizz",color:"#81d4fa",score:91,pH:13,temp:"exo",speed:"fast",explain:"Amphoteric metal action! Aluminium dissolves in strong base just like in acid, vigorously liberating hydrogen gas bubbles.",fact:"Commercial lye drain cleaners contain aluminium flakes to generate boiling hot gas agitation.",safety:"Caustic alkali solution." },
  { r:["k","i2"],needsHeat:true,name:"Potassium Iodide Synthesis",eq:"2K + I2 -[heat]-> 2KI + purple vapors",type:"synthesis",anim:"explode",color:"#ba68c8",score:95,pH:7,temp:"exo",speed:"instant",explain:"Potassium metal combines vigorously with iodine crystals amid clouds of glowing purple vapor to produce white KI crystals.",fact:"Potassium iodide is stockpiled near nuclear facilities to saturate the human thyroid against radioiodine.",safety:"Dangerous reaction! Fume hood required." },
  { r:["al","h2so4"],name:"Aluminium Sulfate Synthesis",eq:"2Al + 3H2SO4 -> Al2(SO4)3 + 3H2",type:"gas_evolution",anim:"fizz",color:"#b0bec5",score:89,pH:3,temp:"exo",speed:"medium",explain:"Aluminium dissolves in sulfuric acid forming aluminium sulfate (alum precursor) and hydrogen gas.",fact:"Aluminium sulfate is the primary coagulant used by municipal water treatment plants worldwide.",safety:"Acid vapors." },
  { r:["kno3","s"],needsHeat:true,name:"Saltpeter Sulfur Flash",eq:"2KNO3 + S -[heat]-> K2SO4 + 2NO",type:"combustion",anim:"explode",color:"#ffab00",score:92,pH:null,temp:"exo",speed:"instant",explain:"Potassium nitrate rapidly oxidizes molten sulfur with a crackling white-hot pyrotechnic flash.",fact:"Used in traditional fuse formulations and incendiary compositions.",safety:"Pyrotechnic burn hazard." },
];

const ACHIEVEMENTS = [
  { id:"first",icon:"\u{1F389}",title:"First Experiment!",desc:"Complete 1 reaction",check:function(l){return l.length>=1} },
  { id:"five",icon:"\u2B50",title:"Getting Started",desc:"Discover 5 reactions",check:function(l){return l.length>=5} },
  { id:"ten",icon:"\u{1F31F}",title:"Lab Regular",desc:"Discover 10 reactions",check:function(l){return l.length>=10} },
  { id:"twenty",icon:"\u{1F4AB}",title:"Chemistry Whiz",desc:"Discover 20 reactions",check:function(l){return l.length>=20} },
  { id:"thirty",icon:"\u{1F9D1}\u200D\u{1F52C}",title:"Senior Chemist",desc:"Discover 30 reactions",check:function(l){return l.length>=30} },
  { id:"all",icon:"\u{1F451}",title:"Grand Master",desc:"All 54+ reactions!",check:function(l){return l.length>=RXN.length} },
  { id:"thermite",icon:"\u{1F525}",title:"Pyrotechnician",desc:"Ignite 2500°C Thermite",check:function(l){return l.indexOf("al+fe2o3")!==-1||l.indexOf("fe2o3+al")!==-1} },
  { id:"starch_blue",icon:"\u{1F30C}",title:"Midnight Starch",desc:"Form blue polyiodide complex",check:function(l){return l.indexOf("i2+starch")!==-1||l.indexOf("starch+i2")!==-1} },
  { id:"boom",icon:"\u{1F4A5}",title:"First Explosion",desc:"Trigger explosive reaction",check:function(l){return l.some(function(k){var r=RXN.find(function(x){return x.r.slice().sort().join("+")===k});return r&&r.anim==="explode"})} },
  { id:"golden",icon:"\u{1F308}",title:"Golden Rain",desc:"Discover Lead Iodide precipitate",check:function(l){return l.indexOf("ki+pb_no3_2")!==-1||l.indexOf("pb_no3_2+ki")!==-1} },
  { id:"smoke",icon:"\u{1F4A8}",title:"Smoke Alchemist",desc:"Synthesize NH4Cl dense smoke",check:function(l){return l.indexOf("hcl+nh3")!==-1||l.indexOf("nh3+hcl")!==-1} },
  { id:"burner_master",icon:"\u{1F525}",title:"Pyromaniac",desc:"Trigger a heated reaction",check:function(l){return l.some(function(k){var r=RXN.find(function(x){return x.r.slice().sort().join("+")===k});return r&&r.needsHeat})} },
  { id:"indicator_all",icon:"\u{1FA77}",title:"Color Expert",desc:"All 4 indicator reactions",check:function(l){return["hcl+phenol","naoh+phenol","hcl+litmus","litmus+naoh"].every(function(i){return l.indexOf(i)!==-1})} },
  { id:"displace_all",icon:"\u2694\uFE0F",title:"Displacement Master",desc:"3 displacement reactions",check:function(l){return["cuso4+fe","cuso4+zn","agno3+fe"].every(function(i){return l.indexOf(i)!==-1})} },
  { id:"perfect",icon:"\u{1F4AF}",title:"Perfect Score",desc:"100-score volcano reaction",check:function(l){return l.indexOf("baking_soda+vinegar")!==-1||l.indexOf("vinegar+baking_soda")!==-1} },
  { id:"cold",icon:"\u{1F976}",title:"Ice Cold!",desc:"Endothermic reaction",check:function(l){return l.indexOf("ca_oh_2+nh4cl")!==-1} },
  { id:"mole_crafter",icon:"\u{1F9F8}",title:"Stuffed Mole Maker",desc:"Crafted & saved your Stuffed Mole mascot",check:function(l){ try { return !!localStorage.getItem("labcraft_mole_crafted"); } catch(e){ return false; } } },
  { id:"mole_celebrator",icon:"\u{1F389}",title:"Mole Day VIP",desc:"Celebrated Mole Day 6.022x10^23 party",check:function(l){ try { return !!localStorage.getItem("labcraft_mole_celebrated"); } catch(e){ return false; } } },
];

const CHALLENGES = [
  { id:"c1",text:"Find the Volcano",target:"baking_soda+vinegar" },
  { id:"c2",text:"White precipitate",target:"agno3+nacl" },
  { id:"c3",text:"Endothermic reaction",target:"ca_oh_2+nh4cl" },
  { id:"c4",text:"Turn indicator PINK",target:"naoh+phenol" },
  { id:"c5",text:"Displace copper with iron",target:"cuso4+fe" },
  { id:"c6",text:"Elephant toothpaste",target:"h2o2+mno2" },
  { id:"c7",text:"Lime water CO2 test",target:"ca_oh_2+co2" },
  { id:"c8",text:"Golden Rain precipitate",target:"ki+pb_no3_2" },
  { id:"c9",text:"Dense white smoke",target:"hcl+nh3" },
  { id:"c10",text:"Synthesize Iron Sulfide (Heat)",target:"fe+s" },
  { id:"c11",text:"Silver Crystal Tree",target:"agno3+cu" },
  { id:"c12",text:"Potassium Violet Explosion",target:"h2o+k" },
  { id:"c13",text:"Ignite 2500°C Thermite (Heat)",target:"al+fe2o3" },
  { id:"c14",text:"Gunpowder Deflagration (Heat)",target:"c+kno3" },
  { id:"c15",text:"Turn Starch Midnight Blue",target:"i2+starch" },
  { id:"c16",text:"Dissolve Aluminium in Acid",target:"al+hcl" },
];

/* ═══════════════════════════════════════════════════════════════════════
   PHASE 3: UNIFIED CAREER PROGRESSION, CAMPAIGN CASE FILES & SAFETY ENGINE
   ═══════════════════════════════════════════════════════════════════════ */
const CAREER_STORAGE_KEY = "labcraft_career_v1";

const SCIENTIST_RANKS = [
  { level: 1, title: "Lab Intern", minXp: 0, badge: "🧪", color: "#94a3b8", bg: "rgba(148,163,184,0.16)" },
  { level: 2, title: "Glassware Rookie", minXp: 150, badge: "⚗️", color: "#38bdf8", bg: "rgba(56,189,248,0.16)" },
  { level: 3, title: "Titration Specialist", minXp: 400, badge: "💧", color: "#00e5ff", bg: "rgba(0,229,255,0.16)" },
  { level: 4, title: "Flame Analyst", minXp: 750, badge: "🔥", color: "#fb923c", bg: "rgba(251,146,60,0.18)" },
  { level: 5, title: "Synthesis Engineer", minXp: 1200, badge: "⚡", color: "#00e676", bg: "rgba(0,230,118,0.16)" },
  { level: 6, title: "Hazmat Commander", minXp: 1800, badge: "🛡️", color: "#facc15", bg: "rgba(250,204,21,0.18)" },
  { level: 7, title: "Chief Alchemist", minXp: 2600, badge: "🔮", color: "#c084fc", bg: "rgba(192,132,252,0.18)" },
  { level: 8, title: "Nobel Laureate", minXp: 3600, badge: "🏆", color: "#ffd700", bg: "rgba(255,215,0,0.22)" }
];

function getRankForXP(xp) {
  var val = Math.max(0, Number(xp) || 0);
  var current = SCIENTIST_RANKS[0];
  var next = SCIENTIST_RANKS[1] || null;
  for (var i = 0; i < SCIENTIST_RANKS.length; i++) {
    if (val >= SCIENTIST_RANKS[i].minXp) {
      current = SCIENTIST_RANKS[i];
      next = SCIENTIST_RANKS[i + 1] || null;
    }
  }
  var span = next ? (next.minXp - current.minXp) : 1;
  var progress = next ? Math.min(100, Math.max(0, ((val - current.minXp) / span) * 100)) : 100;
  return { current: current, next: next, progress: progress, xpToNext: next ? Math.max(0, next.minXp - val) : 0 };
}

function getTodayDateKey(date) {
  var d = date || new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function getYesterdayDateKey() {
  var d = new Date();
  d.setDate(d.getDate() - 1);
  return getTodayDateKey(d);
}

/* Counts today towards the daily streak; returns the same object if today is already counted. */
function withDailyActivity(career) {
  var today = getTodayDateKey();
  var dc = career.dailyChecklist || {};
  if (dc.lastCompletedDate === today) return career;
  var next = dc.lastCompletedDate === getYesterdayDateKey() ? (Number(dc.streak) || 0) + 1 : 1;
  return Object.assign({}, career, {
    dailyChecklist: Object.assign({}, dc, { streak: next, lastCompletedDate: today })
  });
}

function loadCareerState() {
  try {
    var raw = localStorage.getItem(CAREER_STORAGE_KEY);
    if (raw) {
      var parsed = JSON.parse(raw);
      return {
        xp: Number(parsed.xp) || 0,
        awardedKeys: parsed.awardedKeys && typeof parsed.awardedKeys === "object" ? parsed.awardedKeys : {},
        campaign: parsed.campaign && typeof parsed.campaign === "object" ? parsed.campaign : {},
        ppeEnabled: typeof parsed.ppeEnabled === "boolean" ? parsed.ppeEnabled : true,
        safetyBonusCount: Number(parsed.safetyBonusCount) || 0,
        dailyChecklist: parsed.dailyChecklist && typeof parsed.dailyChecklist === "object" ? parsed.dailyChecklist : { date: getTodayDateKey(), bonusDone: false, dailyMissionDone: false, streak: 0, lastCompletedDate: "" }
      };
    }
  } catch (e) {}

  var seedXp = 0;
  var awarded = {};
  try {
    var oldLog = JSON.parse(localStorage.getItem("labcraft_v2_log") || "[]");
    if (Array.isArray(oldLog)) {
      oldLog.forEach(function(k) {
        awarded["rxn:" + k] = true;
        seedXp += 40;
      });
    }
  } catch (e) {}
  try {
    var oldReal = JSON.parse(localStorage.getItem("labcraft_reallab_found") || "[]");
    if (Array.isArray(oldReal)) {
      oldReal.forEach(function(id) {
        awarded["reallab:" + id] = true;
        seedXp += 50;
      });
    }
  } catch (e) {}
  try {
    var oldChemle = JSON.parse(localStorage.getItem("labcraft_chemle_stats") || "{}");
    if (oldChemle && oldChemle.won) {
      seedXp += Math.min(300, oldChemle.won * 50);
    }
  } catch (e) {}

  var migrated = {
    xp: seedXp,
    awardedKeys: awarded,
    campaign: {},
    ppeEnabled: true,
    safetyBonusCount: 0,
    dailyChecklist: { date: getTodayDateKey(), bonusDone: false, dailyMissionDone: false, streak: 0, lastCompletedDate: "" }
  };
  try { localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(migrated)); } catch (e) {}
  return migrated;
}

function saveCareerState(career) {
  try { localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(career)); } catch (e) {}
}

const CAMPAIGN_CHAPTERS = [
  {
    id: "ch1",
    num: 1,
    title: "Chapter 1: Fundamentals & Safety",
    subtitle: "2D Cyber-Alchemy Lab • Synthesis & Constraints",
    color: "#00e676",
    modeLabel: "2D LAB",
    missions: [
      { id: "ch1_m1", code: "CASE #01", title: "Acid-Base Neutralization", desc: "Synthesize HCl + NaOH to form neutral salt water (pH 7).", targetTab: "lab", rxnKey: "hcl+naoh", constraintText: "Use exact 2 reactants, 0 hazards", constraintType: "no_hazard", hints: ["Arm HCl 37% and NaOH 10M", "Press REACT without overheating"] },
      { id: "ch1_m2", code: "CASE #02", title: "The Baking Soda Volcano", desc: "Erupt CO2 gas with Vinegar + Baking Soda.", targetTab: "lab", rxnKey: "baking_soda+vinegar", constraintText: "Complete with Burner OFF (No overheating)", constraintType: "no_heat", hints: ["Open Full Inventory if needed", "Combine Vinegar + Baking Soda with Burner OFF"] },
      { id: "ch1_m3", code: "CASE #03", title: "Hydrogen Pop Test", desc: "React Zinc metal with HCl to liberate flammable H2 gas.", targetTab: "lab", rxnKey: "hcl+zn", constraintText: "Equip PPE Safety Shield before reacting", constraintType: "require_ppe", hints: ["Toggle PPE Shield ON in the top HUD", "Mix Zinc (Zn) + HCl"] },
      { id: "ch1_m4", code: "CASE #04", title: "Copper Displacement", desc: "Displace metallic copper using an Iron nail in CuSO4.", targetTab: "lab", rxnKey: "cuso4+fe", constraintText: "Complete cleanly with 0 safety alerts", constraintType: "no_hazard", hints: ["Mix CuSO4 + Fe (Iron)", "Observe blue solution turning pale green"] },
      { id: "ch1_m5", code: "CASE #05", title: "Endothermic Deep Freeze", desc: "Plunge vessel temperature below freezing using NH4Cl + Ca(OH)2.", targetTab: "lab", rxnKey: "ca_oh_2+nh4cl", constraintText: "Keep Burner OFF for pure endothermic chill", constraintType: "no_heat", hints: ["Combine NH4Cl + Ca(OH)2", "Keep Bunsen Burner OFF"] },
      { id: "ch1_m6", code: "CASE #06", title: "Golden Rain Precipitate", desc: "Create dazzling golden Lead Iodide crystals.", targetTab: "lab", rxnKey: "ki+pb_no3_2", constraintText: "Equip PPE Shield (Toxic Lead Salt)", constraintType: "require_ppe", hints: ["Turn PPE Shield ON", "Mix KI + Pb(NO3)2"] }
    ]
  },
  {
    id: "ch2",
    num: 2,
    title: "Chapter 2: Ghar Ka Lab & Food Detective",
    subtitle: "3D Real Lab • Household Mysteries & Electrolysis",
    color: "#00e5ff",
    modeLabel: "3D REAL LAB",
    missions: [
      { id: "ch2_m1", code: "CASE #07", title: "Haldi Adulteration Detective", desc: "Screen turmeric powder for toxic Metanil Yellow dye using HCl.", targetTab: "reallab", realLabId: "haldi_adulteration", constraintText: "Equip PPE Shield for acid dropper", constraintType: "require_ppe", hints: ["Add Haldi (Turmeric) + HCl", "Keep PPE Shield ON"] },
      { id: "ch2_m2", code: "CASE #08", title: "3-Part Haldi Stain Reversal", desc: "Turn turmeric red with NaOH, then reverse it back to yellow with Lemon!", targetTab: "reallab", realLabId: "haldi_reversal", constraintText: "Use all 3 reagents in the 3D beaker", constraintType: "no_hazard", hints: ["Combine Haldi + NaOH + Lemon Juice", "Click Run Experiment"] },
      { id: "ch2_m3", code: "CASE #09", title: "Milk Starch Adulteration", desc: "Test milk for hidden maida/starch thickeners with Iodine.", targetTab: "reallab", realLabId: "milk_starch", constraintText: "Complete safely with PPE Shield", constraintType: "require_ppe", hints: ["Mix Milk + Iodine (I2)", "Watch for deep blue-black complex"] },
      { id: "ch2_m4", code: "CASE #10", title: "Electrolysis of Brine", desc: "Split salt water into H2 & Cl2 gases using DC Electrodes.", targetTab: "reallab", realLabId: "electrolysis_brine", constraintText: "Turn DC Electrodes ON", constraintType: "no_hazard", hints: ["Add Water (H2O) + Salt (NaCl)", "Toggle DC Electrodes ON"] },
      { id: "ch2_m5", code: "CASE #11", title: "Fitkari Water Purification", desc: "Coagulate & settle suspended dirt in muddy water using Alum.", targetTab: "reallab", realLabId: "fitkari_water", constraintText: "No burner needed", constraintType: "no_heat", hints: ["Combine Muddy Water + Fitkari (Alum)", "Watch impurities settle"] },
      { id: "ch2_m6", code: "CASE #12", title: "Homemade Paneer Science", desc: "Unfold casein micelles using heat + citric acid.", targetTab: "reallab", realLabId: "milk_paneer", constraintText: "Enable Burner Heat to curdle", constraintType: "no_hazard", hints: ["Add Milk + Lemon Juice", "Turn Burner Heat ON (Level 1 or 2)"] }
    ]
  },
  {
    id: "ch3",
    num: 3,
    title: "Chapter 3: Master Analyst",
    subtitle: "Flame Spectroscopy & Precision Titration",
    color: "#ffd700",
    modeLabel: "ANALYTICAL",
    missions: [
      { id: "ch3_m1", code: "CASE #13", title: "Flame Detective I", desc: "Identify 3 unknown metal salts in a row via Flame Test Mystery Quiz.", targetTab: "calc", targetTool: "flame", reqStreak: 3, constraintText: "Achieve a 3-win streak in Mystery mode", constraintType: "streak", hints: ["Switch to Mystery Sample Quiz", "Match wavelength nm & flame color"] },
      { id: "ch3_m2", code: "CASE #14", title: "Spectroscopy Ace", desc: "Identify 5 unknown salts in a row using emission peaks & cobalt glass.", targetTab: "calc", targetTool: "flame", reqStreak: 5, constraintText: "Achieve a 5-win streak in Mystery mode", constraintType: "streak", hints: ["Use Cobalt Blue Glass when Na masks K", "Hit 5 consecutive correct answers"] },
      { id: "ch3_m3", code: "CASE #15", title: "Precision Equivalence", desc: "Titrate 0.1M HCl with NaOH to hit 20.0 mL ± 0.3 mL (pH 7.0 ± 0.3).", targetTab: "calc", targetTool: "titration", reqGradeA: true, constraintText: "Do not overshoot past 20.3 mL", constraintType: "precision", hints: ["Drip fast to 18 mL, then use +0.1 mL drops", "Click Evaluate Endpoint at faint pink"] },
      { id: "ch3_m4", code: "CASE #16", title: "Universal Indicator Mastery", desc: "Hit Grade A+ equivalence (20.0 ± 0.3 mL) using Universal or Methyl Orange.", targetTab: "calc", targetTool: "titration", reqGradeA: true, reqAltIndicator: true, constraintText: "Use Universal or Methyl Orange indicator", constraintType: "precision", hints: ["Select Universal Rainbow or Methyl Orange", "Stop at 20.0 mL ± 0.3 mL"] }
    ]
  }
];

function getAllCampaignMissions() {
  var all = [];
  CAMPAIGN_CHAPTERS.forEach(function(ch) {
    ch.missions.forEach(function(m) { all.push(m); });
  });
  return all;
}

function getDailyBonusMission() {
  var dayNum = typeof getChemleDayNumber === "function" ? getChemleDayNumber() : Math.floor(Date.now() / 86400000);
  var pool = [
    { id: "daily_flame", label: "Identify 1 Mystery Salt in Flame Test", tab: "calc", tool: "flame" },
    { id: "daily_titration", label: "Hit Grade A+ or B in Acid-Base Titration", tab: "calc", tool: "titration" },
    { id: "daily_reallab", label: "Run any 3D Real Lab Experiment", tab: "reallab" },
    { id: "daily_quiz", label: "Complete a 10-Question Chemistry Quiz", tab: "quiz" }
  ];
  return pool[Math.abs(dayNum) % pool.length];
}

function incrementExplosionCounter() {
  try {
    var cur = parseInt(localStorage.getItem("labcraft_explosions_count") || "0", 10) || 0;
    localStorage.setItem("labcraft_explosions_count", String(cur + 1));
    return cur + 1;
  } catch (e) { return 1; }
}

/* ═══ SOUND SYNTHESIS ═══ */
var _audioCtx = null;
var _noiseBuffer = null;
function getAudioCtx() {
  if (!_audioCtx) {
    try { _audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch(e) { return null; }
  }
  if (_audioCtx && _audioCtx.state === "suspended") { try { _audioCtx.resume(); } catch(e){} }
  return _audioCtx;
}
function getNoiseBuffer(ctx) {
  if (_noiseBuffer) return _noiseBuffer;
  var len = ctx.sampleRate * 2;
  _noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
  var d = _noiseBuffer.getChannelData(0);
  for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return _noiseBuffer;
}

function _bubble(ctx, t, freq, amp) {
  var o = ctx.createOscillator();
  var g = ctx.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(freq * 2.2, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.5), t + 0.08);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(amp, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(g); g.connect(ctx.destination);
  o.start(t); o.stop(t + 0.14);
}

function playFizz() {
  var ctx = getAudioCtx(); if (!ctx) return;
  var t0 = ctx.currentTime;
  var src = ctx.createBufferSource(); src.buffer = getNoiseBuffer(ctx); src.loop = true;
  var hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 1800; hp.Q.value = 0.7;
  var hg = ctx.createGain();
  hg.gain.setValueAtTime(0.0001, t0);
  hg.gain.exponentialRampToValueAtTime(0.05, t0 + 0.08);
  hg.gain.linearRampToValueAtTime(0.04, t0 + 1.4);
  hg.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.0);
  src.connect(hp); hp.connect(hg); hg.connect(ctx.destination);
  src.start(t0); src.stop(t0 + 2.05);
  for (var i = 0; i < 22; i++) {
    var bt = t0 + 0.05 + Math.random() * 1.7;
    var f = 180 + Math.random() * 520;
    _bubble(ctx, bt, f, 0.07 + Math.random() * 0.06);
  }
}

function playExplode() {
  var ctx = getAudioCtx(); if (!ctx) return;
  var t0 = ctx.currentTime;
  var src = ctx.createBufferSource(); src.buffer = getNoiseBuffer(ctx);
  var lp = ctx.createBiquadFilter(); lp.type = "lowpass";
  lp.frequency.setValueAtTime(2400, t0);
  lp.frequency.exponentialRampToValueAtTime(180, t0 + 0.7);
  var ng = ctx.createGain();
  ng.gain.setValueAtTime(0.5, t0);
  ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.85);
  src.connect(lp); lp.connect(ng); ng.connect(ctx.destination);
  src.start(t0); src.stop(t0 + 0.9);

  var o = ctx.createOscillator();
  var og = ctx.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(140, t0);
  o.frequency.exponentialRampToValueAtTime(38, t0 + 0.5);
  og.gain.setValueAtTime(0.6, t0);
  og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.55);
  o.connect(og); og.connect(ctx.destination);
  o.start(t0); o.stop(t0 + 0.6);
}

function playWhoosh() {
  var ctx = getAudioCtx(); if (!ctx) return;
  var t0 = ctx.currentTime;
  var src = ctx.createBufferSource(); src.buffer = getNoiseBuffer(ctx);
  var bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(300, t0);
  bp.frequency.exponentialRampToValueAtTime(1800, t0 + 0.3);
  bp.frequency.exponentialRampToValueAtTime(500, t0 + 0.9);
  var ng = ctx.createGain();
  ng.gain.setValueAtTime(0.0001, t0);
  ng.gain.exponentialRampToValueAtTime(0.2, t0 + 0.15);
  ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.95);
  src.connect(bp); bp.connect(ng); ng.connect(ctx.destination);
  src.start(t0); src.stop(t0 + 1.0);
}

function playPlop() {
  var ctx = getAudioCtx(); if (!ctx) return;
  var t0 = ctx.currentTime;
  var o = ctx.createOscillator();
  var g = ctx.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(520, t0);
  o.frequency.exponentialRampToValueAtTime(140, t0 + 0.18);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.25);
  o.connect(g); g.connect(ctx.destination);
  o.start(t0); o.stop(t0 + 0.28);
}

function playTick() {
  var ctx = getAudioCtx(); if (!ctx) return;
  var t0 = ctx.currentTime;
  var o = ctx.createOscillator();
  var g = ctx.createGain();
  o.type = "triangle";
  o.frequency.setValueAtTime(900, t0);
  o.frequency.exponentialRampToValueAtTime(500, t0 + 0.04);
  g.gain.setValueAtTime(0.08, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.06);
  o.connect(g); g.connect(ctx.destination);
  o.start(t0); o.stop(t0 + 0.07);
}

function playAchievement() {
  var ctx = getAudioCtx(); if (!ctx) return;
  var t0 = ctx.currentTime;
  var notes = [523.25, 659.25, 783.99, 1046.50];
  notes.forEach(function(f, i) {
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = "triangle";
    o.frequency.value = f;
    var st = t0 + i * 0.09;
    g.gain.setValueAtTime(0.0001, st);
    g.gain.exponentialRampToValueAtTime(0.12, st + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, st + 0.3);
    o.connect(g); g.connect(ctx.destination);
    o.start(st); o.stop(st + 0.32);
  });
}

function playFlameCrackle() {
  var ctx = getAudioCtx(); if (!ctx) return;
  try {
    var t0 = ctx.currentTime;
    var src = ctx.createBufferSource(); src.buffer = getNoiseBuffer(ctx);
    var bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 2.5;
    bp.frequency.setValueAtTime(600, t0);
    bp.frequency.exponentialRampToValueAtTime(1600, t0 + 0.15);
    bp.frequency.exponentialRampToValueAtTime(450, t0 + 0.45);
    var ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t0);
    ng.gain.exponentialRampToValueAtTime(0.2, t0 + 0.04);
    ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
    src.connect(bp); bp.connect(ng); ng.connect(ctx.destination);
    src.start(t0); src.stop(t0 + 0.55);
  } catch(e){}
}

function playMoleSqueak() {
  var ctx = getAudioCtx(); if (!ctx) return;
  var t0 = ctx.currentTime;
  var o = ctx.createOscillator();
  var g = ctx.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(750, t0);
  o.frequency.exponentialRampToValueAtTime(1450, t0 + 0.08);
  o.frequency.exponentialRampToValueAtTime(1100, t0 + 0.16);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
  o.connect(g); g.connect(ctx.destination);
  o.start(t0); o.stop(t0 + 0.24);
}

function playMoleCelebration() {
  var ctx = getAudioCtx(); if (!ctx) return;
  var t0 = ctx.currentTime;
  var notes = [523.25, 659.25, 783.99, 1046.50, 1318.51];
  notes.forEach(function(f, i) {
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = "triangle";
    o.frequency.value = f;
    var st = t0 + i * 0.07;
    g.gain.setValueAtTime(0.0001, st);
    g.gain.exponentialRampToValueAtTime(0.14, st + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, st + 0.28);
    o.connect(g); g.connect(ctx.destination);
    o.start(st); o.stop(st + 0.3);
  });
}


function playFoamEruption() {
  try {
    playWhoosh();
    setTimeout(playFizz, 120);
    setTimeout(playFizz, 350);
    setTimeout(playFizz, 650);
  } catch(e){}
}

function playGlowTone() {
  try {
    var ctx = getAudioCtx();
    if (!ctx) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(440, t);
    osc.frequency.exponentialRampToValueAtTime(880, t + 1.2);
    gain.gain.setValueAtTime(0.01, t);
    gain.gain.linearRampToValueAtTime(0.25, t + 0.3);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 1.8);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 1.8);
  } catch(e){}
}

window._labSoundOn = true;

function playPourSound() {
  if (!window._labSoundOn) return;
  try {
    var ctx = getAudioCtx(); if (!ctx) return;
    var t0 = ctx.currentTime;
    var src = ctx.createBufferSource(); src.buffer = getNoiseBuffer(ctx);
    var bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 1.8;
    bp.frequency.setValueAtTime(380, t0);
    bp.frequency.exponentialRampToValueAtTime(1150, t0 + 0.55);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.11, t0 + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.65);
    src.connect(bp); bp.connect(g); g.connect(ctx.destination);
    src.start(t0); src.stop(t0 + 0.68);
    _bubble(ctx, t0 + 0.14, 280, 0.06);
    _bubble(ctx, t0 + 0.28, 390, 0.07);
    _bubble(ctx, t0 + 0.42, 520, 0.08);
  } catch(e){}
}

var LabAmbientAudio = (function() {
  var running = false;
  var flameSrc = null, flameFilter = null, flameGain = null;
  var stirSrc = null, stirFilter = null, stirGain = null;
  var elecSrc = null, elecFilter = null, elecGain = null;
  var clinkTimer = null;

  function ensureStarted() {
    if (running) return true;
    var ctx = getAudioCtx();
    if (!ctx) return false;
    try {
      var buf = getNoiseBuffer(ctx);
      flameSrc = ctx.createBufferSource(); flameSrc.buffer = buf; flameSrc.loop = true;
      flameFilter = ctx.createBiquadFilter(); flameFilter.type = "bandpass"; flameFilter.frequency.value = 500; flameFilter.Q.value = 1.0;
      flameGain = ctx.createGain(); flameGain.gain.value = 0.0001;
      flameSrc.connect(flameFilter); flameFilter.connect(flameGain); flameGain.connect(ctx.destination);
      flameSrc.start();

      stirSrc = ctx.createBufferSource(); stirSrc.buffer = buf; stirSrc.loop = true;
      stirFilter = ctx.createBiquadFilter(); stirFilter.type = "lowpass"; stirFilter.frequency.value = 380;
      stirGain = ctx.createGain(); stirGain.gain.value = 0.0001;
      stirSrc.connect(stirFilter); stirFilter.connect(stirGain); stirGain.connect(ctx.destination);
      stirSrc.start();

      elecSrc = ctx.createBufferSource(); elecSrc.buffer = buf; elecSrc.loop = true;
      elecFilter = ctx.createBiquadFilter(); elecFilter.type = "highpass"; elecFilter.frequency.value = 2600;
      elecGain = ctx.createGain(); elecGain.gain.value = 0.0001;
      elecSrc.connect(elecFilter); elecFilter.connect(elecGain); elecGain.connect(ctx.destination);
      elecSrc.start();

      running = true;
      return true;
    } catch(e) {
      stopAll();
      return false;
    }
  }

  function playClink() {
    if (!window._labSoundOn) return;
    try {
      var ctx = getAudioCtx(); if (!ctx) return;
      var t0 = ctx.currentTime;
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(2200 + Math.random() * 450, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.028, t0 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.07);
      o.connect(g); g.connect(ctx.destination);
      o.start(t0); o.stop(t0 + 0.08);
    } catch(e){}
  }

  function stopAll() {
    running = false;
    if (clinkTimer) { clearInterval(clinkTimer); clinkTimer = null; }
    [flameSrc, stirSrc, elecSrc].forEach(function(s) {
      if (s) { try { s.stop(); s.disconnect(); } catch(e){} }
    });
    flameSrc = stirSrc = elecSrc = null;
    flameFilter = stirFilter = elecFilter = null;
    flameGain = stirGain = elecGain = null;
  }

  function update(opts) {
    if (!opts || !opts.active || !window._labSoundOn || opts.soundOn === false) {
      stopAll();
      return;
    }
    var needLoop = (opts.heatLevel > 0) || (opts.stirRpm > 0) || !!opts.electrodesOn;
    if (!needLoop) {
      stopAll();
      return;
    }
    if (!ensureStarted()) return;
    var ctx = getAudioCtx(); if (!ctx) return;
    var now = ctx.currentTime;

    if (opts.heatLevel > 0) {
      flameFilter.frequency.setTargetAtTime(opts.heatLevel === 2 ? 980 : 420, now, 0.08);
      flameFilter.Q.setTargetAtTime(opts.heatLevel === 2 ? 0.8 : 1.2, now, 0.08);
      flameGain.gain.setTargetAtTime(opts.heatLevel === 2 ? 0.085 : 0.04, now, 0.08);
    } else {
      flameGain.gain.setTargetAtTime(0.0001, now, 0.06);
    }

    if (opts.stirRpm > 0) {
      var rpmNorm = Math.min(1, opts.stirRpm / 600);
      stirFilter.frequency.setTargetAtTime(300 + rpmNorm * 320, now, 0.08);
      stirGain.gain.setTargetAtTime(0.032 * rpmNorm, now, 0.08);
      if (!clinkTimer) {
        clinkTimer = setInterval(playClink, 750);
      }
    } else {
      stirGain.gain.setTargetAtTime(0.0001, now, 0.06);
      if (clinkTimer) { clearInterval(clinkTimer); clinkTimer = null; }
    }

    if (opts.electrodesOn) {
      elecGain.gain.setTargetAtTime(0.024, now, 0.08);
    } else {
      elecGain.gain.setTargetAtTime(0.0001, now, 0.06);
    }
  }

  return { update: update, stopAll: stopAll };
})();

function playBeep(type) {
  try {
    triggerHaptic(type);
    if (!window._labSoundOn) return;
    if (type === "pour") return playPourSound();
    if (type === "shutter" || type === "snapshot") return playCameraShutter();
    if (type === "explode") return playExplode();
    if (type === "whoosh" || type === "combustion") return playWhoosh();
    if (type === "plop" || type === "precip") return playPlop();
    if (type === "achievement") return playAchievement();
    if (type === "fizz") return playFizz();
    if (type === "flame" || type === "crackle") return playFlameCrackle();
    if (type === "mole_squeak") return playMoleSqueak();
    if (type === "mole_celebrate") return playMoleCelebration();
    return playTick();
  } catch (e) { /* silent */ }
}

/* ═══ HELPERS ═══ */
function findReaction(b, isHeated) {
  if (b.length !== 2) return null;
  var ids = [b[0].id, b[1].id];
  return RXN.find(function(r) {
    if (r.r.indexOf(ids[0]) === -1 || r.r.indexOf(ids[1]) === -1) return false;
    if (r.needsHeat && !isHeated) return false;
    return true;
  }) || null;
}

function findPotentialReaction(b) {
  if (b.length !== 2) return null;
  var ids = [b[0].id, b[1].id];
  return RXN.find(function(r) {
    return r.r.indexOf(ids[0]) !== -1 && r.r.indexOf(ids[1]) !== -1;
  }) || null;
}

function pHColor(pH) {
  if (pH === null) return "#666";
  if (pH <= 2) return "#ff1744"; if (pH <= 4) return "#ff5722"; if (pH <= 6) return "#ffab00";
  if (pH === 7) return "#76ff03"; if (pH <= 9) return "#00e5ff"; if (pH <= 11) return "#2979ff";
  return "#7c4dff";
}

function pHLabel(pH) {
  if (pH === null) return "N/A";
  if (pH <= 2) return "Strongly Acidic"; if (pH <= 6) return "Acidic";
  if (pH === 7) return "Neutral"; if (pH <= 11) return "Basic";
  return "Strongly Basic";
}

function sdots(s) { return s==="instant"?"####":s==="fast"?"###-":s==="medium"?"##--":"#---"; }
function scol(s) { return s==="instant"?"#ff1744":s==="fast"?"#ff9100":s==="medium"?"#ffd600":"#76ff03"; }

/* ═══ THEME ═══ */
function themeStyles(theme) {
  var fontSans = "'Inter', 'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  var fontMono = "'JetBrains Mono', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, monospace";
  if (theme === "light") return {
    bg: "radial-gradient(circle at 18% 0%, rgba(0,200,83,0.08) 0%, transparent 45%), radial-gradient(circle at 85% 15%, rgba(14,165,233,0.08) 0%, transparent 45%), linear-gradient(180deg, #f4f7fb 0%, #e6edf6 100%)",
    text: "#0f172a",
    textDim: "#475569",
    textMute: "#64748b",
    surface: "rgba(255,255,255,0.92)",
    surfaceAlt: "rgba(15,23,42,0.04)",
    border: "rgba(15,23,42,0.12)",
    borderSoft: "rgba(15,23,42,0.07)",
    headerBg: "rgba(244,247,251,0.85)",
    headerBorder: "rgba(15,23,42,0.10)",
    beakerBg: "rgba(255,255,255,0.88)",
    glassStroke: "rgba(15,23,42,0.45)",
    glassBg: "rgba(255,255,255,0.74)",
    glassBorder: "rgba(255,255,255,0.92)",
    cardShadow: "0 10px 28px -12px rgba(15,23,42,0.14), inset 0 1px 0 rgba(255,255,255,0.9)",
    accentGlow: "0 6px 22px rgba(0,200,83,0.22)",
    pillBg: "rgba(15,23,42,0.05)",
    dangerGlow: "0 4px 16px rgba(239,68,68,0.2)",
    fontSans: fontSans,
    fontMono: fontMono,
    isLight: true,
  };
  return {
    bg: "radial-gradient(circle at 18% 0%, rgba(0,230,118,0.08) 0%, transparent 42%), radial-gradient(circle at 85% 15%, rgba(56,189,248,0.09) 0%, transparent 45%), linear-gradient(180deg, #050811 0%, #0b1222 100%)",
    text: "#eef2ff",
    textDim: "#94a3b8",
    textMute: "#64748b",
    surface: "rgba(12,18,34,0.88)",
    surfaceAlt: "rgba(255,255,255,0.035)",
    border: "rgba(255,255,255,0.10)",
    borderSoft: "rgba(255,255,255,0.06)",
    headerBg: "rgba(5,8,17,0.82)",
    headerBorder: "rgba(255,255,255,0.08)",
    beakerBg: "rgba(10,14,28,0.92)",
    glassStroke: "rgba(255,255,255,0.45)",
    glassBg: "rgba(15,23,42,0.65)",
    glassBorder: "rgba(255,255,255,0.12)",
    cardShadow: "0 10px 30px -10px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.06)",
    accentGlow: "0 0 24px rgba(0,230,118,0.28)",
    pillBg: "rgba(255,255,255,0.06)",
    dangerGlow: "0 0 20px rgba(239,68,68,0.28)",
    fontSans: fontSans,
    fontMono: fontMono,
    isLight: false,
  };
}

/* ═══ DUOTONE GLOWING SVG ICON SYSTEM ═══ */
function LabIcon(props) {
  var name = props.name || "flask";
  var size = props.size || 20;
  var color = props.color || "currentColor";
  var glow = props.glow;
  var svgStyle = Object.assign({
    display: "inline-block",
    flexShrink: 0,
    verticalAlign: "middle",
    filter: glow ? ("drop-shadow(0 0 8px " + (typeof glow === "string" ? glow : color) + ")") : undefined
  }, props.style || {});

  if (name === "emblem") {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" style={svgStyle} aria-hidden="true">
        <circle cx="32" cy="34" r="26" fill={color} fillOpacity="0.08" stroke={color} strokeOpacity="0.22" strokeWidth="1.2" strokeDasharray="3 4" />
        <path d="M24 10H40M27 10V23L15.5 44.5C13.6 48 16.1 52 20.1 52H43.9C47.9 52 50.4 48 48.5 44.5L37 23V10" stroke={color} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M19.2 38.5H44.8L48.5 44.5C50.4 48 47.9 52 43.9 52H20.1C16.1 52 13.6 48 15.5 44.5L19.2 38.5Z" fill={color} fillOpacity="0.28" />
        <path d="M22 44.5C26 42 30 46 35 44C38.5 42.6 41.5 43.5 43.5 45" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
        <circle cx="28" cy="46" r="2.2" fill="#38bdf8" />
        <circle cx="36" cy="42" r="1.6" fill={color} />
        <circle cx="32" cy="31" r="2" fill={color} fillOpacity="0.85" />
        <circle cx="29" cy="19" r="1.5" fill="#38bdf8" />
        <circle cx="35" cy="14" r="1.8" fill={color} />
      </svg>
    );
  }
  if (name === "reallab") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <path d="M7 5H17V16.5C17 18.4 15.4 20 13.5 20H10.5C8.6 20 7 18.4 7 16.5V5Z" fill={color} fillOpacity="0.16" stroke={color} strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M7 13H17" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
        <ellipse cx="12" cy="11" rx="8.5" ry="3.2" transform="rotate(-24 12 11)" stroke={color} strokeOpacity="0.7" strokeWidth="1.3" />
        <circle cx="17.5" cy="7.5" r="1.3" fill={color} />
      </svg>
    );
  }
  if (name === "chemle") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <rect x="3" y="3" width="8" height="8" rx="2" fill={color} fillOpacity="0.28" stroke={color} strokeWidth="1.7" />
        <rect x="13" y="3" width="8" height="8" rx="2" fill={color} fillOpacity="0.08" stroke={color} strokeWidth="1.7" />
        <rect x="3" y="13" width="8" height="8" rx="2" fill={color} fillOpacity="0.08" stroke={color} strokeWidth="1.7" />
        <rect x="13" y="13" width="8" height="8" rx="2" fill={color} fillOpacity="0.28" stroke={color} strokeWidth="1.7" />
        <path d="M5.8 7H8.2M15.8 17H18.2" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === "megafx") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <path d="M13 2L4.5 13H11.5L10.5 22L19.5 10.5H12.5L13 2Z" fill={color} fillOpacity="0.22" stroke={color} strokeWidth="1.8" strokeLinejoin="round" />
        <circle cx="19" cy="5" r="1.2" fill={color} />
        <circle cx="5" cy="19" r="1.2" fill={color} />
      </svg>
    );
  }
  if (name === "periodic") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <rect x="3" y="4" width="4.5" height="4.5" rx="1" fill={color} fillOpacity="0.28" stroke={color} strokeWidth="1.5" />
        <rect x="16.5" y="4" width="4.5" height="4.5" rx="1" fill={color} fillOpacity="0.28" stroke={color} strokeWidth="1.5" />
        <rect x="3" y="10" width="4.5" height="4.5" rx="1" stroke={color} strokeWidth="1.5" />
        <rect x="9.75" y="10" width="4.5" height="4.5" rx="1" fill={color} fillOpacity="0.14" stroke={color} strokeWidth="1.5" />
        <rect x="16.5" y="10" width="4.5" height="4.5" rx="1" stroke={color} strokeWidth="1.5" />
        <rect x="3" y="16" width="4.5" height="4.5" rx="1" stroke={color} strokeWidth="1.5" />
        <rect x="9.75" y="16" width="4.5" height="4.5" rx="1" fill={color} fillOpacity="0.14" stroke={color} strokeWidth="1.5" />
        <rect x="16.5" y="16" width="4.5" height="4.5" rx="1" fill={color} fillOpacity="0.28" stroke={color} strokeWidth="1.5" />
      </svg>
    );
  }
  if (name === "mole") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <circle cx="7" cy="7.5" r="2.5" fill={color} fillOpacity="0.2" stroke={color} strokeWidth="1.6" />
        <circle cx="17" cy="7.5" r="2.5" fill={color} fillOpacity="0.2" stroke={color} strokeWidth="1.6" />
        <ellipse cx="12" cy="13.5" rx="7.5" ry="6.5" fill={color} fillOpacity="0.16" stroke={color} strokeWidth="1.8" />
        <circle cx="9.2" cy="12" r="1" fill={color} />
        <circle cx="14.8" cy="12" r="1" fill={color} />
        <ellipse cx="12" cy="14.5" rx="2.2" ry="1.4" fill={color} />
        <path d="M5.5 14.5H8M16 14.5H18.5" stroke={color} strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === "tools") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <path d="M12 4V20M5 20H19" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
        <path d="M5 8H19" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
        <path d="M5 8L3 13.5C3 14.6 4 15.5 5 15.5C6 15.5 7 14.6 7 13.5L5 8Z" fill={color} fillOpacity="0.24" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M19 8L17 13.5C17 14.6 18 15.5 19 15.5C20 15.5 21 14.6 21 13.5L19 8Z" fill={color} fillOpacity="0.24" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    );
  }
  if (name === "idcard") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <rect x="2.5" y="5" width="19" height="14" rx="2.5" fill={color} fillOpacity="0.14" stroke={color} strokeWidth="1.8" />
        <circle cx="8" cy="11.5" r="2" fill={color} fillOpacity="0.35" stroke={color} strokeWidth="1.5" />
        <path d="M5.5 16C6.1 14.6 7 14 8 14C9 14 9.9 14.6 10.5 16" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
        <path d="M13.5 10H18.5M13.5 13.5H17.5" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === "crown") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <path d="M3.5 17.5L5 7.5L9.5 12L12 5.5L14.5 12L19 7.5L20.5 17.5H3.5Z" fill={color} fillOpacity="0.26" stroke={color} strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M4.5 20H19.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === "soundOn") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <path d="M11 5L6 9H3V15H6L11 19V5Z" fill={color} fillOpacity="0.2" stroke={color} strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M15.5 8.5C16.8 9.8 16.8 14.2 15.5 15.5M18.5 6C21 8.5 21 15.5 18.5 18" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === "soundOff") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <path d="M11 5L6 9H3V15H6L11 19V5Z" fill={color} fillOpacity="0.14" stroke={color} strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M16 9.5L20.5 14M20.5 9.5L16 14" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === "sun") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <circle cx="12" cy="12" r="4.2" fill={color} fillOpacity="0.25" stroke={color} strokeWidth="1.8" />
        <path d="M12 2.5V4.8M12 19.2V21.5M4.8 4.8L6.5 6.5M17.5 17.5L19.2 19.2M2.5 12H4.8M19.2 12H21.5M4.8 19.2L6.5 17.5M17.5 6.5L19.2 4.8" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === "moon") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <path d="M20.2 14.8A8.5 8.5 0 0 1 9.2 3.8A8.5 8.5 0 1 0 20.2 14.8Z" fill={color} fillOpacity="0.22" stroke={color} strokeWidth="1.8" strokeLinejoin="round" />
      </svg>
    );
  }
  if (name === "reset") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <path d="M4 12A8 8 0 1 0 6.3 6.3L4 8.5M4 4V8.5H8.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (name === "share") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <circle cx="18" cy="5.5" r="2.5" fill={color} fillOpacity="0.24" stroke={color} strokeWidth="1.7" />
        <circle cx="6" cy="12" r="2.5" fill={color} fillOpacity="0.24" stroke={color} strokeWidth="1.7" />
        <circle cx="18" cy="18.5" r="2.5" fill={color} fillOpacity="0.24" stroke={color} strokeWidth="1.7" />
        <path d="M8.2 10.8L15.8 6.7M8.2 13.2L15.8 17.3" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === "play") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <path d="M7 5.2L19 12L7 18.8V5.2Z" fill={color} stroke={color} strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
    );
  }
  if (name === "arrow") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <path d="M5 12H19M13 6L19 12L13 18" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (name === "copy") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <rect x="9" y="9" width="11" height="11" rx="2" fill={color} fillOpacity="0.16" stroke={color} strokeWidth="1.7" />
        <path d="M5 15H4.5C3.7 15 3 14.3 3 13.5V4.5C3 3.7 3.7 3 4.5 3H13.5C14.3 3 15 3.7 15 4.5V5" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === "check") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <path d="M5 12.5L9.5 17L19 7.5" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (name === "book") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <path d="M4 5.5C4 4.4 4.9 3.5 6 3.5H12V20.5H6C4.9 20.5 4 19.6 4 18.5V5.5Z" fill={color} fillOpacity="0.16" stroke={color} strokeWidth="1.7" />
        <path d="M20 5.5C20 4.4 19.1 3.5 18 3.5H12V20.5H18C19.1 20.5 20 19.6 20 18.5V5.5Z" fill={color} fillOpacity="0.08" stroke={color} strokeWidth="1.7" />
      </svg>
    );
  }
  if (name === "quests") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" fill={color} fillOpacity="0.12" stroke={color} strokeWidth="1.7" />
        <circle cx="12" cy="12" r="4.5" stroke={color} strokeWidth="1.6" />
        <circle cx="12" cy="12" r="1.5" fill={color} />
      </svg>
    );
  }
  if (name === "badges") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <circle cx="12" cy="9.5" r="5.5" fill={color} fillOpacity="0.2" stroke={color} strokeWidth="1.7" />
        <path d="M9 14.5L7.5 21L12 18.5L16.5 21L15 14.5" stroke={color} strokeWidth="1.7" strokeLinejoin="round" />
      </svg>
    );
  }
  if (name === "stats") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <rect x="4" y="13" width="3.5" height="7" rx="1" fill={color} fillOpacity="0.24" stroke={color} strokeWidth="1.6" />
        <rect x="10.25" y="8" width="3.5" height="12" rx="1" fill={color} fillOpacity="0.24" stroke={color} strokeWidth="1.6" />
        <rect x="16.5" y="4" width="3.5" height="16" rx="1" fill={color} fillOpacity="0.24" stroke={color} strokeWidth="1.6" />
      </svg>
    );
  }
  if (name === "quiz") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill={color} fillOpacity="0.14" stroke={color} strokeWidth="1.7" />
        <path d="M9.5 9.2C9.5 7.8 10.6 7 12 7C13.4 7 14.4 7.8 14.4 9C14.4 10.2 13.2 10.8 12.2 11.4C11.9 11.6 11.8 12 11.8 12.6V13.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="12" cy="16.8" r="1.1" fill={color} />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={svgStyle} aria-hidden="true">
      <path d="M9 3H15M10 3V8.5L5.2 17.2C4.5 18.5 5.4 20 6.9 20H17.1C18.6 20 19.5 18.5 18.8 17.2L14 8.5V3" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6.8 14.5H17.2L18.8 17.2C19.5 18.5 18.6 20 17.1 20H6.9C5.4 20 4.5 18.5 5.2 17.2L6.8 14.5Z" fill={color} fillOpacity="0.26" />
      <circle cx="10.5" cy="17" r="1" fill={color} />
      <circle cx="13.8" cy="16" r="0.9" fill={color} />
    </svg>
  );
}

/* ═══ MOLECULAR CPK MINI-STRUCTURES ═══ */
var ATOM_COLORS = {
  H:"#f5f5f5", O:"#ff5252", N:"#3f51b5", C:"#555555",
  Na:"#ffd54f", K:"#9575cd", Cl:"#69f0ae", F:"#aeea00",
  Mg:"#7cb342", Ca:"#558b2f", Fe:"#bf6b00", Cu:"#ef6c00",
  Zn:"#90a4ae", Ag:"#bdbdbd", S:"#fbc02d", Mn:"#9c27b0",
  Al:"#cfd8dc", Pb:"#607d8b", I:"#7e57c2", Br:"#8d6e63",
};

var MOL = {
  "H2O":   { atoms:[["O",0,-2,11],["H",-15,10,7],["H",15,10,7]], bonds:[[0,1],[0,2]] },
  "H2":    { atoms:[["H",-10,0,8],["H",10,0,8]], bonds:[[0,1]] },
  "O2":    { atoms:[["O",-12,0,11],["O",12,0,11]], bonds:[[0,1]] },
  "CO2":   { atoms:[["O",-20,0,10],["C",0,0,9],["O",20,0,10]], bonds:[[0,1],[1,2]] },
  "NH3":   { atoms:[["N",0,-6,11],["H",-16,8,7],["H",16,8,7],["H",0,16,7]], bonds:[[0,1],[0,2],[0,3]] },
  "NaCl":  { atoms:[["Na",-13,0,12],["Cl",13,0,12]], bonds:[[0,1]] },
  "KCl":   { atoms:[["K",-13,0,12],["Cl",13,0,12]], bonds:[[0,1]] },
  "MgO":   { atoms:[["Mg",-13,0,12],["O",13,0,11]], bonds:[[0,1]] },
  "CuO":   { atoms:[["Cu",-12,0,12],["O",12,0,11]], bonds:[[0,1]] },
  "CaO":   { atoms:[["Ca",-13,0,12],["O",13,0,11]], bonds:[[0,1]] },
  "FeS":   { atoms:[["Fe",-12,0,12],["S",12,0,11]], bonds:[[0,1]] },
  "Cu2S":  { atoms:[["S",0,0,11],["Cu",-17,0,11],["Cu",17,0,11]], bonds:[[0,1],[0,2]] },
  "NO2":   { atoms:[["N",0,-3,10],["O",-15,8,9],["O",15,8,9]], bonds:[[0,1],[0,2]] },
  "SO2":   { atoms:[["S",0,-3,11],["O",-15,8,9],["O",15,8,9]], bonds:[[0,1],[0,2]] },
  "PbI2":  { atoms:[["Pb",0,0,13],["I",-20,0,11],["I",20,0,11]], bonds:[[0,1],[0,2]] },
  "NH4Cl": { atoms:[["N",0,0,10],["H",-12,-8,6],["H",12,-8,6],["H",0,14,6],["Cl",0,-18,11]], bonds:[[0,1],[0,2],[0,3],[0,4]] },
  "MgCl2": { atoms:[["Mg",0,0,11],["Cl",-20,2,11],["Cl",20,2,11]], bonds:[[0,1],[0,2]] },
  "CaCl2": { atoms:[["Ca",0,0,12],["Cl",-20,2,11],["Cl",20,2,11]], bonds:[[0,1],[0,2]] },
  "ZnCl2": { atoms:[["Zn",0,0,11],["Cl",-20,2,11],["Cl",20,2,11]], bonds:[[0,1],[0,2]] },
  "FeCl2": { atoms:[["Fe",0,0,11],["Cl",-20,2,11],["Cl",20,2,11]], bonds:[[0,1],[0,2]] },
  "HCl":   { atoms:[["H",-10,0,7],["Cl",10,0,11]], bonds:[[0,1]] },
  "AgCl":  { atoms:[["Ag",-13,0,12],["Cl",13,0,12]], bonds:[[0,1]] },
  "AgI":   { atoms:[["Ag",-13,0,12],["I",13,0,12]], bonds:[[0,1]] },
  "NaOH":  { atoms:[["Na",-16,0,12],["O",4,0,10],["H",18,9,7]], bonds:[[0,1],[1,2]] },
  "KOH":   { atoms:[["K",-16,0,12],["O",4,0,10],["H",18,9,7]], bonds:[[0,1],[1,2]] },
  "Cu(OH)2": { atoms:[["Cu",0,0,11],["O",-16,-4,9],["O",16,-4,9],["H",-24,5,6],["H",24,5,6]], bonds:[[0,1],[0,2],[1,3],[2,4]] },
  "NaNO3": { atoms:[["N",0,0,9],["O",-15,-7,9],["O",15,-7,9],["O",0,14,9],["Na",0,-22,11]], bonds:[[0,1],[0,2],[0,3],[0,4]] },
  "KNO3":  { atoms:[["N",0,0,9],["O",-15,-7,9],["O",15,-7,9],["O",0,14,9],["K",0,-22,11]], bonds:[[0,1],[0,2],[0,3],[0,4]] },
  "Na2SO4":{ atoms:[["S",0,0,10],["O",-15,-8,9],["O",15,-8,9],["O",-9,14,9],["O",9,14,9]], bonds:[[0,1],[0,2],[0,3],[0,4]] },
  "MgSO4": { atoms:[["S",0,0,10],["O",-15,-8,9],["O",15,-8,9],["O",-9,14,9],["O",9,14,9]], bonds:[[0,1],[0,2],[0,3],[0,4]] },
  "ZnSO4": { atoms:[["S",0,0,10],["O",-15,-8,9],["O",15,-8,9],["O",-9,14,9],["O",9,14,9]], bonds:[[0,1],[0,2],[0,3],[0,4]] },
  "FeSO4": { atoms:[["S",0,0,10],["O",-15,-8,9],["O",15,-8,9],["O",-9,14,9],["O",9,14,9]], bonds:[[0,1],[0,2],[0,3],[0,4]] },
  "CuSO4": { atoms:[["S",0,0,10],["O",-15,-8,9],["O",15,-8,9],["O",-9,14,9],["O",9,14,9]], bonds:[[0,1],[0,2],[0,3],[0,4]] },
  "CaCO3": { atoms:[["C",0,0,9],["O",-16,-5,10],["O",16,-5,10],["O",0,15,10],["Ca",0,-20,12]], bonds:[[0,1],[0,2],[0,3],[0,4]] },
  "Cu":    { atoms:[["Cu",0,0,14]], bonds:[] },
  "Ag":    { atoms:[["Ag",0,0,14]], bonds:[] },
  "Fe":    { atoms:[["Fe",0,0,14]], bonds:[] },
};

function parseProducts(eq) {
  var rhs = eq.split("->")[1] || "";
  return rhs.split("+").map(function(p) {
    return p.trim().replace(/^\d+\s*/, "").split(/\s+/)[0];
  }).filter(function(p) { return p && p !== "fire" && p !== "heat" && p !== "light" && p !== "lilac" && MOL[p]; });
}

function MoleculeView(props) {
  var molKey = props.molKey;
  var T = props.T || themeStyles("dark");
  var mol = MOL[molKey];
  if (!mol) return null;
  var size = 88;
  var cx = size/2, cy = size/2;
  var bondColor = T.isLight ? "#666" : "#aaa";
  var labelColor = T.isLight ? "#fff" : "#111";
  return (
    <div style={{ display:"flex",flexDirection:"column",alignItems:"center" }}>
      <svg width={size} height={size} viewBox={"0 0 "+size+" "+size} style={{ background:"radial-gradient(circle at 50% 40%,rgba(64,196,255,.1),transparent 70%)",borderRadius:10 }}>
        <defs>
          {Object.keys(ATOM_COLORS).map(function(k) {
            return <radialGradient key={k} id={"atomg_"+k} cx="35%" cy="35%">
              <stop offset="0%" stopColor="#fff" stopOpacity="0.95"/>
              <stop offset="45%" stopColor={ATOM_COLORS[k]} stopOpacity="1"/>
              <stop offset="100%" stopColor={ATOM_COLORS[k]} stopOpacity="0.55"/>
            </radialGradient>;
          })}
        </defs>
        {mol.bonds.map(function(b,i) {
          var a1 = mol.atoms[b[0]], a2 = mol.atoms[b[1]];
          return <line key={"bb"+i} x1={cx+a1[1]} y1={cy+a1[2]} x2={cx+a2[1]} y2={cy+a2[2]} stroke={bondColor} strokeWidth="3" strokeLinecap="round" opacity="0.55"/>;
        })}
        {mol.atoms.map(function(a,i) {
          return <g key={"aa"+i}>
            <circle cx={cx+a[1]+1} cy={cy+a[2]+2} r={a[3]} fill="#000" opacity="0.25"/>
            <circle cx={cx+a[1]} cy={cy+a[2]} r={a[3]} fill={"url(#atomg_"+a[0]+")"} stroke={ATOM_COLORS[a[0]]||"#888"} strokeWidth="0.6"/>
            <text x={cx+a[1]} y={cy+a[2]+a[3]/3+1} textAnchor="middle" fontSize={11} fontWeight="900" fill={labelColor} fontFamily="inherit">{a[0]}</text>
          </g>;
        })}
      </svg>
      <div style={{ fontSize:12,color:"#90caf9",fontWeight:700,marginTop:3,letterSpacing:1 }}>{molKey}</div>
    </div>
  );
}

/* ═══ BUNSEN BURNER SVG ═══ */
function BunsenBurner(props) {
  var heat = props.heat;
  return (
    <svg width="64" height="32" viewBox="0 0 64 32" style={{ overflow:"visible" }}>
      <defs>
        <radialGradient id="flameOuter" cx="50%" cy="80%" r="55%">
          <stop offset="0%" stopColor="#ffff00" stopOpacity="0.95" />
          <stop offset="45%" stopColor="#ff5722" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#ff1744" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="flameInner" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="#00e5ff" stopOpacity="0.95" />
          <stop offset="70%" stopColor="#2979ff" stopOpacity="0.8" />
          <stop offset="100%" stopColor="#d500f9" stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* Burner Base & Stem */}
      <rect x="28" y="15" width="8" height="13" rx="1" fill="#78909c" stroke="#455a64" strokeWidth="1" />
      <rect x="20" y="27" width="24" height="4" rx="2" fill="#546e7a" stroke="#37474f" strokeWidth="1" />
      <circle cx="32" cy="21" r="2.2" fill="#263238" />

      {/* Flame when heat is ON */}
      {heat && (
        <g>
          {/* Outer orange/yellow flame with flickering animation */}
          <path d="M 32 -7 Q 24 6 26 15 Q 32 17 38 15 Q 40 6 32 -7 Z" fill="url(#flameOuter)">
            <animate attributeName="d" values="M 32 -7 Q 24 6 26 15 Q 32 17 38 15 Q 40 6 32 -7 Z;M 32 -11 Q 22 5 26 15 Q 32 18 38 15 Q 42 5 32 -11 Z;M 32 -8 Q 25 7 26 15 Q 32 17 38 15 Q 39 7 32 -8 Z" dur="0.22s" repeatCount="indefinite" />
          </path>
          {/* Inner hot blue cone */}
          <path d="M 32 3 Q 28 9 29 15 Q 32 16 35 15 Q 36 9 32 3 Z" fill="url(#flameInner)">
            <animate attributeName="d" values="M 32 3 Q 28 9 29 15 Q 32 16 35 15 Q 36 9 32 3 Z;M 32 0 Q 27 8 29 15 Q 32 16.5 35 15 Q 37 8 32 0 Z;M 32 3 Q 28 9 29 15 Q 32 16 35 15 Q 36 9 32 3 Z" dur="0.28s" repeatCount="indefinite" />
          </path>
          <circle cx="32" cy="7" r="14" fill="#ff6d00" opacity="0.2">
            <animate attributeName="opacity" values="0.15;0.28;0.15" dur="0.35s" repeatCount="indefinite" />
          </circle>
        </g>
      )}
    </svg>
  );
}

/* ═══ BEAKER SVG ═══ */
function Beaker(props) {
  var bench = props.bench;
  var running = props.running;
  var done = props.done;
  var color = props.color || "#666";
  var T = props.T || themeStyles("dark");
  var c1 = bench[0] && bench[0].color;
  var c2 = bench[1] && bench[1].color;
  var fillCount = bench.length;

  return (
    <svg width="86" height="106" viewBox="0 0 86 106">
      <defs>
        <linearGradient id="bkLiqA" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={c1||"#333"} stopOpacity="0.55"/>
          <stop offset="100%" stopColor={c1||"#333"} stopOpacity="0.95"/>
        </linearGradient>
        <linearGradient id="bkLiqB" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={c2||"#333"} stopOpacity="0.55"/>
          <stop offset="100%" stopColor={c2||"#333"} stopOpacity="0.95"/>
        </linearGradient>
        <linearGradient id="bkLiqMix" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.65"/>
          <stop offset="100%" stopColor={color} stopOpacity="1"/>
        </linearGradient>
        <clipPath id="bkClip">
          <path d="M 22 30 L 22 86 Q 22 94 30 94 L 56 94 Q 64 94 64 86 L 64 30 Z"/>
        </clipPath>
      </defs>

      {/* Glass body */}
      <path d="M 20 22 L 20 86 Q 20 96 30 96 L 56 96 Q 66 96 66 86 L 66 22"
        fill={T.isLight?"rgba(255,255,255,0.4)":"rgba(255,255,255,0.04)"}
        stroke={T.glassStroke} strokeWidth="1.6" strokeLinejoin="round"/>
      <line x1="14" y1="22" x2="72" y2="22" stroke={T.glassStroke} strokeWidth="1.6" strokeLinecap="round"/>
      {[40,55,70].map(function(y,i) {
        return <line key={i} x1="20" y1={y} x2="26" y2={y} stroke={T.glassStroke} strokeWidth="0.8" opacity="0.6"/>;
      })}

      <g clipPath="url(#bkClip)">
        {fillCount === 1 && c1 && (
          <rect x="20" y="65" width="46" height="35" fill="url(#bkLiqA)">
            <animate attributeName="y" values="67;63;67" dur="2.2s" repeatCount="indefinite"/>
          </rect>
        )}
        {fillCount === 2 && !running && !done && (
          <g>
            <rect x="20" y="62" width="23" height="35" fill="url(#bkLiqA)"/>
            <rect x="43" y="62" width="23" height="35" fill="url(#bkLiqB)"/>
            <line x1="43" y1="62" x2="43" y2="96" stroke="rgba(255,255,255,0.25)" strokeWidth="0.5"/>
          </g>
        )}
        {(running || done) && fillCount === 2 && (
          <g>
            <rect x="20" y="55" width="46" height="42" fill="url(#bkLiqMix)">
              {running && <animate attributeName="opacity" values="0.55;1;0.7;1" dur="0.55s" repeatCount="indefinite"/>}
            </rect>
            <path d="M 20 56 Q 30 52 43 56 T 66 56 L 66 60 L 20 60 Z" fill={color} opacity="0.8">
              {running && <animate attributeName="d" values="M 20 56 Q 30 52 43 56 T 66 56 L 66 60 L 20 60 Z;M 20 58 Q 30 54 43 58 T 66 58 L 66 60 L 20 60 Z;M 20 56 Q 30 52 43 56 T 66 56 L 66 60 L 20 60 Z" dur="0.7s" repeatCount="indefinite"/>}
            </path>
            {running && <g>
              <circle cx="32" cy="80" r="3" fill="rgba(255,255,255,0.7)">
                <animate attributeName="cy" values="92;55" dur="1.2s" repeatCount="indefinite"/>
                <animate attributeName="opacity" values="0;1;0" dur="1.2s" repeatCount="indefinite"/>
              </circle>
              <circle cx="46" cy="78" r="2.5" fill="rgba(255,255,255,0.7)">
                <animate attributeName="cy" values="92;55" dur="1.4s" repeatCount="indefinite" begin="0.3s"/>
                <animate attributeName="opacity" values="0;1;0" dur="1.4s" repeatCount="indefinite" begin="0.3s"/>
              </circle>
              <circle cx="55" cy="82" r="2" fill="rgba(255,255,255,0.5)">
                <animate attributeName="cy" values="92;55" dur="1s" repeatCount="indefinite" begin="0.6s"/>
                <animate attributeName="opacity" values="0;1;0" dur="1s" repeatCount="indefinite" begin="0.6s"/>
              </circle>
            </g>}
          </g>
        )}
      </g>
      <line x1="26" y1="34" x2="26" y2="80" stroke="rgba(255,255,255,0.3)" strokeWidth="2.5" strokeLinecap="round"/>
    </svg>
  );
}

/* ═══ THERMOMETER SVG ═══ */
function Thermometer(props) {
  var temp = props.temp;
  var active = props.active;
  var T = props.T || themeStyles("dark");

  var level, color, label;
  if (!active || !temp) { level = 0.4; color = T.isLight ? "#999" : "#666"; label = "--"; }
  else if (temp === "exo") { level = 0.9; color = "#ff5722"; label = "HOT"; }
  else if (temp === "endo") { level = 0.12; color = "#00bcd4"; label = "COLD"; }
  else { level = 0.5; color = "#9e9e9e"; label = "OK"; }

  var fillTop = 84 - level * 60;

  return (
    <svg width="30" height="106" viewBox="0 0 30 106">
      <defs>
        <linearGradient id="thGlass" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={T.isLight?"rgba(0,0,0,0.05)":"rgba(255,255,255,0.06)"}/>
          <stop offset="50%" stopColor={T.isLight?"rgba(0,0,0,0.12)":"rgba(255,255,255,0.22)"}/>
          <stop offset="100%" stopColor={T.isLight?"rgba(0,0,0,0.05)":"rgba(255,255,255,0.06)"}/>
        </linearGradient>
      </defs>
      <circle cx="15" cy="90" r="9" fill={T.isLight?"rgba(0,0,0,0.05)":"rgba(255,255,255,0.06)"} stroke={T.glassStroke} strokeWidth="1.3"/>
      <circle cx="15" cy="90" r="7" fill={color}>
        {active && <animate attributeName="r" values="7;7.8;7" dur="1.1s" repeatCount="indefinite"/>}
      </circle>
      <rect x="11.5" y="20" width="7" height="68" rx="3.5" fill="url(#thGlass)" stroke={T.glassStroke} strokeWidth="1.3"/>
      <rect x="13" y={fillTop} width="4" height={88-fillTop} fill={color} style={{ transition:"y 1.4s ease-out, height 1.4s ease-out" }}/>
      {[28,40,52,64,76].map(function(y,i) {
        return <line key={i} x1="19" y1={y} x2="23" y2={y} stroke={T.glassStroke} strokeWidth="0.9" opacity="0.7"/>;
      })}
      <text x="15" y="14" textAnchor="middle" fontSize="11" fontWeight="900" fill={color} fontFamily="inherit">{label}</text>
    </svg>
  );
}

/* ═══ PARTICLES HOOK (NO-OP: visuals rendered by LabCraftFXCanvas) ═══ */
function useParticles() {
  var emptyRef = useRef([]);
  var emit = useCallback(function() {}, []);
  return { particles: emptyRef.current, emit: emit };
}

/* ═══ PERIODIC TRENDS GRAPH ═══ */
function TrendsGraph(props) {
  var prop = COLOR_PROPS[props.prop];
  var T = props.T;
  if (!prop || !prop.get) return null;
  var W = 340, H = 200;
  var pad = { l:36, r:10, t:14, b:24 };
  var iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;

  var points = EL.map(function(e) { return { n:e.n, v:prop.get(e), cat:e.cat, s:e.s }; })
                 .filter(function(p) { return p.v != null && !isNaN(p.v); });
  if (!points.length) return <div style={{ color:T.textDim, fontSize:13, padding:20 }}>No data</div>;

  var vMin = Math.min.apply(null, points.map(function(p){return p.v}));
  var vMax = Math.max.apply(null, points.map(function(p){return p.v}));
  if (vMin === vMax) vMax = vMin + 1;
  var nMax = 118;

  function px(n) { return pad.l + (n / nMax) * iw; }
  function py(v) { return pad.t + ih - ((v - vMin) / (vMax - vMin)) * ih; }

  var yTicks = [vMin, (vMin+vMax)/2, vMax];
  var fmt = function(v) {
    var a = Math.abs(v);
    if (a >= 1000) return Math.round(v);
    if (a >= 10) return Math.round(v*10)/10;
    return Math.round(v*100)/100;
  };

  var periodStarts = [3,11,19,37,55,87];
  var lineColor = T.isLight ? "#1976d2" : "#40c4ff";

  return (
    <svg width="100%" height={H} viewBox={"0 0 "+W+" "+H} preserveAspectRatio="xMidYMid meet">
      {periodStarts.map(function(s, i) {
        return <line key={"ps"+i} x1={px(s)} y1={pad.t} x2={px(s)} y2={pad.t+ih} stroke={T.headerBorder} strokeWidth="0.5" strokeDasharray="2,3"/>;
      })}
      {yTicks.map(function(v, i) {
        var y = py(v);
        return <g key={"yt"+i}>
          <line x1={pad.l} y1={y} x2={W-pad.r} y2={y} stroke={T.headerBorder} strokeWidth="0.5"/>
          <text x={pad.l-5} y={y+3} fontSize="11" fill={T.textDim} textAnchor="end" fontFamily="inherit">{fmt(v)}</text>
        </g>;
      })}
      {[1,18,36,54,86,118].map(function(n, i) {
        var x = px(n);
        return <g key={"xt"+i}>
          <line x1={x} y1={pad.t+ih} x2={x} y2={pad.t+ih+3} stroke={T.headerBorder} strokeWidth="0.6"/>
          <text x={x} y={pad.t+ih+12} fontSize="11" fill={T.textDim} textAnchor="middle" fontFamily="inherit">{n}</text>
        </g>;
      })}
      <polyline points={points.map(function(p){return px(p.n)+","+py(p.v)}).join(" ")} fill="none" stroke={lineColor} strokeWidth="1" opacity="0.45"/>
      {points.map(function(p, i) {
        return <circle key={"d"+i} cx={px(p.n)} cy={py(p.v)} r="2.4" fill={CC[p.cat]||"#666"} stroke={T.isLight?"#fff":"#0a0e18"} strokeWidth="0.4"/>;
      })}
      <text x={W/2} y={H-2} fontSize="11" fill={T.textDim} textAnchor="middle" fontFamily="inherit">Atomic Number →</text>
      <text x={6} y={pad.t+ih/2} fontSize="11" fill={T.textDim} textAnchor="middle" fontFamily="inherit" transform={"rotate(-90 6 "+(pad.t+ih/2)+")"}>{prop.label}</text>
    </svg>
  );
}

/* ═══ COMPARE VIEW ═══ */
function CompareView(props) {
  var a = props.elements[0];
  var b = props.elements[1];
  var T = props.T;

  function row(label, av, bv, unit) {
    var aNum = (av==null||av==="?"||av==="Ancient")?null:parseFloat(av);
    var bNum = (bv==null||bv==="?"||bv==="Ancient")?null:parseFloat(bv);
    var aBig = aNum!=null && bNum!=null && aNum > bNum;
    var bBig = aNum!=null && bNum!=null && bNum > aNum;
    var aDisp = (av==null||av==="?")?"--":(av+(unit||""));
    var bDisp = (bv==null||bv==="?")?"--":(bv+(unit||""));
    return <div style={{ display:"grid",gridTemplateColumns:"1fr 96px 1fr",gap:5,marginBottom:5,alignItems:"center" }}>
      <div style={{ fontSize:12,fontWeight:700,color:aBig?"#00e676":(bBig?T.textDim:T.text),textAlign:"right" }}>{aDisp}</div>
      <div style={{ fontSize:11,color:T.textDim,textAlign:"center",fontWeight:700,letterSpacing:0.5 }}>{label}</div>
      <div style={{ fontSize:12,fontWeight:700,color:bBig?"#00e676":(aBig?T.textDim:T.text) }}>{bDisp}</div>
    </div>;
  }

  return (
    <div>
      <div style={{ display:"flex",alignItems:"center",marginBottom:14 }}>
        <div style={{ flex:1,textAlign:"center",paddingRight:6 }}>
          <div style={{ fontSize:12,color:T.textDim }}>#{a.n}</div>
          <div style={{ fontSize:34,fontWeight:900,color:CC[a.cat],lineHeight:1 }}>{a.s}</div>
          <div style={{ fontSize:14,color:T.text,marginTop:2 }}>{a.name}</div>
          <div style={{ fontSize:11,padding:"2px 6px",borderRadius:4,display:"inline-block",marginTop:4,background:(CC[a.cat]||"#666")+"22",color:CC[a.cat],border:"1px solid "+(CC[a.cat]||"#666")+"44" }}>{a.cat}</div>
        </div>
        <div style={{ fontSize:17,color:T.textDim,fontWeight:700,padding:"0 4px" }}>VS</div>
        <div style={{ flex:1,textAlign:"center",paddingLeft:6 }}>
          <div style={{ fontSize:12,color:T.textDim }}>#{b.n}</div>
          <div style={{ fontSize:34,fontWeight:900,color:CC[b.cat],lineHeight:1 }}>{b.s}</div>
          <div style={{ fontSize:14,color:T.text,marginTop:2 }}>{b.name}</div>
          <div style={{ fontSize:11,padding:"2px 6px",borderRadius:4,display:"inline-block",marginTop:4,background:(CC[b.cat]||"#666")+"22",color:CC[b.cat],border:"1px solid "+(CC[b.cat]||"#666")+"44" }}>{b.cat}</div>
        </div>
      </div>
      <div style={{ background:T.surfaceAlt,borderRadius:7,padding:8 }}>
        {row("Atomic Mass", a.m, b.m, " u")}
        {row("Group / Period", a.col+"/"+a.row, b.col+"/"+b.row, "")}
        {row("Electronegativity", a.en, b.en, "")}
        {row("Atomic Radius", a.ar, b.ar, " pm")}
        {row("Ionization E.", a.ie, b.ie, " kJ/mol")}
        {row("Melting Pt", a.mp!=null&&a.mp!==-1?a.mp:null, b.mp!=null&&b.mp!==-1?b.mp:null, "°C")}
        {row("Boiling Pt", a.bp!=null&&a.bp!==-1?a.bp:null, b.bp!=null&&b.bp!==-1?b.bp:null, "°C")}
        {row("Density", a.d, b.d, " g/cm³")}
        {row("Discovered", a.disc===-1?"Ancient":String(a.disc), b.disc===-1?"Ancient":String(b.disc), "")}
      </div>
    </div>
  );
}

/* ═══ BOHR ATOM MODEL ═══ */
const SHELL_LABELS = ["K","L","M","N","O","P","Q"];
const CORES = {
  '[He]': { 1:2 },
  '[Ne]': { 1:2, 2:8 },
  '[Ar]': { 1:2, 2:8, 3:8 },
  '[Kr]': { 1:2, 2:8, 3:18, 4:8 },
  '[Xe]': { 1:2, 2:8, 3:18, 4:18, 5:8 },
  '[Rn]': { 1:2, 2:8, 3:18, 4:32, 5:18, 6:8 }
};

function parseElectronShells(cfg) {
  var shells = {};
  if (!cfg) return [];
  var coreMatch = cfg.match(/^(\[[A-Za-z]+\])/);
  var rest = cfg;
  if (coreMatch) {
    var core = coreMatch[1];
    var base = CORES[core] || {};
    for (var k in base) shells[k] = base[k];
    rest = cfg.substring(core.length).trim();
  }
  var terms = rest.match(/(\d)([spdf])(\d+)/g) || [];
  for (var i = 0; i < terms.length; i++) {
    var m = terms[i].match(/(\d)([spdf])(\d+)/);
    if (m) {
      var n = parseInt(m[1], 10);
      var count = parseInt(m[3], 10);
      shells[n] = (shells[n] || 0) + count;
    }
  }
  var maxN = 1;
  for (var sk in shells) { var num = parseInt(sk, 10); if (num > maxN) maxN = num; }
  var res = [];
  for (var s = 1; s <= maxN; s++) res.push(shells[s] || 0);
  return res;
}

function BohrAtomView(props) {
  var el = props.element;
  var T = props.T;
  var shells = useMemo(function() {
    return parseElectronShells(el.config);
  }, [el.config]);

  var size = 160;
  var cx = size / 2, cy = size / 2;
  var maxR = 70;
  var minR = 22;
  var nShells = Math.max(shells.length, 1);
  var rStep = (maxR - minR) / (nShells > 1 ? (nShells - 1) : 1);

  return (
    <div style={{ display:"flex",flexDirection:"column",alignItems:"center",margin:"6px 0 10px" }}>
      <svg width={size} height={size} viewBox={"0 0 "+size+" "+size} style={{ background:"radial-gradient(circle at center,rgba(0,230,118,.08),transparent 75%)",borderRadius:12 }}>
        {/* Glowing Nucleus */}
        <circle cx={cx} cy={cy} r="14" fill="#ff6d00" opacity="0.25">
          <animate attributeName="r" values="13;15.5;13" dur="2s" repeatCount="indefinite" />
        </circle>
        <circle cx={cx} cy={cy} r="11" fill="#ff6d00" stroke="#ffab00" strokeWidth="1" />
        <text x={cx} y={cy+3.5} textAnchor="middle" fontSize="11" fontWeight="900" fill="#fff" fontFamily="inherit">{el.s}</text>

        {/* Orbit Tracks & Electrons */}
        {shells.map(function(eCount, sIdx) {
          var r = nShells === 1 ? 44 : minR + sIdx * rStep;
          var dur = (sIdx + 1) * 3 + "s";
          var isValence = sIdx === shells.length - 1;
          var eColor = isValence ? "#00e676" : "#40c4ff";
          var angles = [];
          for (var i = 0; i < eCount; i++) angles.push((i / eCount) * 2 * Math.PI);

          return (
            <g key={sIdx}>
              <circle cx={cx} cy={cy} r={r} fill="none" stroke={T.isLight ? "rgba(0,0,0,.15)" : "rgba(255,255,255,.12)"} strokeWidth="1" strokeDasharray={isValence ? "3,3" : "none"} />
              <g style={{ transformOrigin: cx+"px "+cy+"px", animation: "spin "+dur+" linear infinite" }}>
                {angles.map(function(ang, aIdx) {
                  var ex = cx + r * Math.cos(ang);
                  var ey = cy + r * Math.sin(ang);
                  return (
                    <circle key={aIdx} cx={ex} cy={ey} r={isValence ? 3.2 : 2.6} fill={eColor} stroke="#000" strokeWidth="0.5" />
                  );
                })}
              </g>
            </g>
          );
        })}
      </svg>
      {/* Shell labels readout */}
      <div style={{ display:"flex",gap:4,marginTop:4,flexWrap:"wrap",justifyContent:"center" }}>
        {shells.map(function(cnt, idx) {
          var isV = idx === shells.length - 1;
          return (
            <span key={idx} style={{ fontSize:11,fontWeight:700,padding:"2px 5px",borderRadius:4,background:isV?"rgba(0,230,118,.15)":T.surfaceAlt,color:isV?"#00e676":T.textDim,border:"1px solid "+(isV?"rgba(0,230,118,.4)":T.borderSoft) }}>
              {SHELL_LABELS[idx]||("S"+(idx+1))}: {cnt}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/* ═══ ELEMENT FLASHCARDS MODAL ═══ */
function ElementFlashcardsModal(props) {
  var T = props.T;
  var onClose = props.onClose;
  var [idx, setIdx] = useState(0);
  var [flipped, setFlipped] = useState(false);
  var [catFilter, setCatFilter] = useState("All");
  var [mastered, setMastered] = useState(function() {
    try {
      var raw = localStorage.getItem("labcraft_mastered_elements");
      return raw ? JSON.parse(raw) : {};
    } catch(e) { return {}; }
  });

  var deck = useMemo(function() {
    if (catFilter === "All") return EL;
    return EL.filter(function(e) { return e.cat === catFilter; });
  }, [catFilter]);

  var current = deck[idx] || EL[0];
  var isMastered = !!mastered[current.n];
  var totalMastered = Object.keys(mastered).length;
  var pct = Math.round((totalMastered / EL.length) * 100);

  function toggleMastered(e) {
    if (e) e.stopPropagation();
    var next = { ...mastered };
    if (next[current.n]) {
      delete next[current.n];
    } else {
      next[current.n] = true;
      try { playBeep("achievement"); } catch(err){}
    }
    setMastered(next);
    try { localStorage.setItem("labcraft_mastered_elements", JSON.stringify(next)); } catch(err){}
  }

  function nextCard() {
    setFlipped(false);
    setIdx(function(i) { return (i + 1) % deck.length; });
    try { playBeep("tick"); } catch(e){}
  }

  function prevCard() {
    setFlipped(false);
    setIdx(function(i) { return (i - 1 + deck.length) % deck.length; });
    try { playBeep("tick"); } catch(e){}
  }

  function shuffleCards() {
    setFlipped(false);
    setIdx(Math.floor(Math.random() * deck.length));
    try { playBeep("whoosh"); } catch(e){}
  }

  var catCol = CC[current.cat] || "#40c4ff";

  return (
    <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,.88)",zIndex:150,display:"flex",alignItems:"center",justifyContent:"center",padding:16 }} onClick={onClose}>
      <div onClick={function(e){e.stopPropagation()}} style={{ background:T.isLight?"#fff":"#0d1117",border:"2px solid "+catCol,borderRadius:16,padding:16,maxWidth:360,width:"100%",maxHeight:"90vh",overflowY:"auto" }}>
        <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8 }}>
          <div>
            <div style={{ fontSize:13,fontWeight:900,color:"#ffd700",letterSpacing:1 }}>🗂️ ELEMENT FLASHCARDS</div>
            <div style={{ fontSize:11,color:T.textDim,marginTop:1 }}>
              Card {idx + 1} / {deck.length} • Mastered: <strong style={{ color:"#00e676" }}>{totalMastered}/118 ({pct}%)</strong>
            </div>
          </div>
          <button aria-label="Close" onClick={onClose} style={{ background:T.surfaceAlt,border:"none",borderRadius:8,width:28,height:28,color:T.textDim,fontSize:16,cursor:"pointer" }}>✕</button>
        </div>

        <div style={{ height:4,borderRadius:2,background:T.surfaceAlt,marginBottom:10,overflow:"hidden" }}>
          <div style={{ height:"100%",background:"linear-gradient(90deg,#00e676,#40c4ff)",width:pct+"%",transition:"width 0.3s ease" }} />
        </div>

        <div style={{ display:"flex",gap:4,overflowX:"auto",paddingBottom:6,marginBottom:8 }}>
          {["All"].concat(Object.keys(CC)).map(function(c) {
            var on = catFilter === c;
            var col = c === "All" ? "#ffd700" : CC[c];
            return (
              <button
                key={c}
                onClick={function(){setCatFilter(c);setIdx(0);setFlipped(false);}}
                style={{
                  padding:"3px 8px",borderRadius:10,fontSize:11,fontWeight:800,fontFamily:"inherit",cursor:"pointer",whiteSpace:"nowrap",
                  background:on ? (col+"25") : T.surfaceAlt,
                  border:"1px solid "+(on ? col : T.borderSoft),
                  color:on ? col : T.textDim
                }}
              >
                {c}
              </button>
            );
          })}
        </div>

        <div
          onClick={function(){setFlipped(!flipped);try{playBeep("tick")}catch(e){}}}
          style={{
            minHeight:240,borderRadius:14,cursor:"pointer",position:"relative",
            background:T.isLight?"linear-gradient(135deg,#f8fafc,#edf2f7)":"linear-gradient(135deg,#131929,#090d16)",
            border:"2px solid "+(isMastered ? "#00e676" : catCol+"66"),
            boxShadow:"0 8px 24px rgba(0,0,0,.25)",padding:18,
            display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",
            textAlign:"center",transition: "transform 0.3s cubic-bezier(.4,0,.2,1), opacity 0.3s cubic-bezier(.4,0,.2,1), background-color 0.3s cubic-bezier(.4,0,.2,1), border-color 0.3s cubic-bezier(.4,0,.2,1)"
          }}
        >
          <button
            onClick={toggleMastered}
            style={{
              position:"absolute",top:12,right:12,background:isMastered?"rgba(0,230,118,.2)":T.surfaceAlt,
              border:"1px solid "+(isMastered?"#00e676":T.borderSoft),borderRadius:8,padding:"4px 8px",
              cursor:"pointer",fontSize:11,fontWeight:800,color:isMastered?"#00e676":T.textDim
            }}
          >
            {isMastered ? "⭐ Mastered ✓" : "☆ Learn"}
          </button>

          {!flipped ? (
            <div style={{ width:"100%" }}>
              <div style={{ fontSize:13,fontWeight:700,color:T.textDim }}>#{current.n}</div>
              <div style={{ fontSize:64,fontWeight:900,color:catCol,lineHeight:1.1,textShadow:"0 0 16px "+catCol+"55" }}>
                {current.s}
              </div>
              <div style={{ fontSize:11,fontWeight:800,display:"inline-block",padding:"3px 10px",borderRadius:6,background:catCol+"22",color:catCol,marginTop:8 }}>
                {current.cat}
              </div>
              <div style={{ fontSize:11,color:T.textDim,marginTop:18,fontStyle:"italic" }}>
                👆 Tap card to flip & reveal properties
              </div>
            </div>
          ) : (
            <div style={{ width:"100%" }}>
              <div style={{ fontSize:22,fontWeight:900,color:T.text }}>{current.name}</div>
              <div style={{ fontSize:12,color:catCol,fontWeight:800,marginTop:2 }}>{current.s} • #{current.n}</div>

              <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:6,margin:"12px 0 10px",textAlign:"left" }}>
                <div style={{ background:T.surfaceAlt,padding:"5px 8px",borderRadius:6 }}>
                  <div style={{ fontSize:11,color:T.textDim,fontWeight:700 }}>ATOMIC MASS</div>
                  <div style={{ fontSize:11,fontWeight:800,color:T.text }}>{current.m} u</div>
                </div>
                <div style={{ background:T.surfaceAlt,padding:"5px 8px",borderRadius:6 }}>
                  <div style={{ fontSize:11,color:T.textDim,fontWeight:700 }}>CONFIG</div>
                  <div style={{ fontSize:11,fontWeight:800,color:T.text }}>{current.config}</div>
                </div>
                <div style={{ background:T.surfaceAlt,padding:"5px 8px",borderRadius:6 }}>
                  <div style={{ fontSize:11,color:T.textDim,fontWeight:700 }}>DENSITY</div>
                  <div style={{ fontSize:11,fontWeight:800,color:T.text }}>{current.d} g/cm³</div>
                </div>
                <div style={{ background:T.surfaceAlt,padding:"5px 8px",borderRadius:6 }}>
                  <div style={{ fontSize:11,color:T.textDim,fontWeight:700 }}>MELTING PT</div>
                  <div style={{ fontSize:11,fontWeight:800,color:T.text }}>{current.mp!=null&&current.mp!==-1?current.mp+"°C":"?"}</div>
                </div>
              </div>

              <div style={{ background:"rgba(255,215,0,.06)",border:"1px solid rgba(255,215,0,.2)",borderRadius:8,padding:8,textAlign:"left" }}>
                <div style={{ fontSize:11,color:"#ffd700",fontWeight:800 }}>DID YOU KNOW?</div>
                <div style={{ fontSize:11,color:T.text,marginTop:2,lineHeight:1.3 }}>{current.fact}</div>
              </div>
            </div>
          )}
        </div>

        <div style={{ display:"flex",gap:6,marginTop:12 }}>
          <button
            onClick={prevCard}
            style={{ flex:1,padding:10,borderRadius:8,background:T.surfaceAlt,border:"1px solid "+T.borderSoft,color:T.text,fontWeight:800,fontSize:12,cursor:"pointer",fontFamily:"inherit" }}
          >
            ⬅ Prev
          </button>
          <button
            onClick={shuffleCards}
            style={{ padding:"10px 14px",borderRadius:8,background:T.surfaceAlt,border:"1px solid "+T.borderSoft,color:"#40c4ff",fontWeight:800,fontSize:12,cursor:"pointer",fontFamily:"inherit" }}
          >
            🔀 Shuffle
          </button>
          <button
            onClick={nextCard}
            style={{ flex:1,padding:10,borderRadius:8,background:"linear-gradient(135deg,#00e676,#00b248)",border:"none",color:"#000",fontWeight:900,fontSize:12,cursor:"pointer",fontFamily:"inherit" }}
          >
            Next ➡
          </button>
        </div>
      </div>
    </div>
  );
}


/* ═══ PERIODIC TABLE DESI MNEMONICS & TRICKS (NEET/JEE/BOARDS) ═══ */
const DESI_MNEMONICS = [
  {
    id: "g1",
    group: "Group 1 (Alkali Metals)",
    block: "s-block",
    range: "#1 - #87",
    color: "#ff6d00",
    hindi: "Happy Little Naive Kids Rub Cat's Fur",
    english: "Happy Little Naive Kids Rub Cat's Fur",
    tip: "Stored under mineral oil due to violent reactivity with water. Soft enough to cut easily with a knife.",
    items: [
      { n: 1, s: "H", name: "Hydrogen", word: "Happy" },
      { n: 3, s: "Li", name: "Lithium", word: "Little" },
      { n: 11, s: "Na", name: "Sodium", word: "Naive" },
      { n: 19, s: "K", name: "Potassium", word: "Kids" },
      { n: 37, s: "Rb", name: "Rubidium", word: "Rub" },
      { n: 55, s: "Cs", name: "Caesium", word: "Cat's" },
      { n: 87, s: "Fr", name: "Francium", word: "Fur" }
    ]
  },
  {
    id: "g2",
    group: "Group 2 (Alkaline Earth Metals)",
    block: "s-block",
    range: "#4 - #88",
    color: "#ffd600",
    hindi: "Beer Mugs Can Serve Bar Rats",
    english: "Beer Mugs Can Serve Bar Rats",
    tip: "Magnesium burns with an intense brilliant white flame. Barium imparts vivid green coloration in pyrotechnics.",
    items: [
      { n: 4, s: "Be", name: "Beryllium", word: "Beer" },
      { n: 12, s: "Mg", name: "Magnesium", word: "Mugs" },
      { n: 20, s: "Ca", name: "Calcium", word: "Can" },
      { n: 38, s: "Sr", name: "Strontium", word: "Serve" },
      { n: 56, s: "Ba", name: "Barium", word: "Bar" },
      { n: 88, s: "Ra", name: "Radium", word: "Rats" }
    ]
  },
  {
    id: "g13",
    group: "Group 13 (Boron Family)",
    block: "p-block",
    range: "#5 - #113",
    color: "#ab47bc",
    hindi: "Bears Always Get In Trouble",
    english: "Bears Always Get In Trouble",
    tip: "Gallium (Ga) has a melting point of just 29.8°C — it turns to liquid inside your warm hand!",
    items: [
      { n: 5, s: "B", name: "Boron", word: "Bears" },
      { n: 13, s: "Al", name: "Aluminium", word: "Always" },
      { n: 31, s: "Ga", name: "Gallium", word: "Get" },
      { n: 49, s: "In", name: "Indium", word: "In" },
      { n: 81, s: "Tl", name: "Thallium", word: "Trouble" },
      { n: 113, s: "Nh", name: "Nihonium", word: "Now" }
    ]
  },
  {
    id: "g14",
    group: "Group 14 (Carbon Family)",
    block: "p-block",
    range: "#6 - #114",
    color: "#42a5f5",
    hindi: "Can Simple Gentle Sons Paint Fences",
    english: "Can Simple Gentle Sons Paint Fences",
    tip: "Carbon exhibits supreme catenation ability, forming millions of stable organic bonds and life molecules.",
    items: [
      { n: 6, s: "C", name: "Carbon", word: "Can" },
      { n: 14, s: "Si", name: "Silicon", word: "Simple" },
      { n: 32, s: "Ge", name: "Germanium", word: "Gentle" },
      { n: 50, s: "Sn", name: "Tin", word: "Sons" },
      { n: 82, s: "Pb", name: "Lead", word: "Paint" },
      { n: 114, s: "Fl", name: "Flerovium", word: "Fences" }
    ]
  },
  {
    id: "g15",
    group: "Group 15 (Pnictogens / Nitrogen Family)",
    block: "p-block",
    range: "#7 - #115",
    color: "#26a69a",
    hindi: "New Police Assigns Subordinate Bribes Modestly",
    english: "New Police Assigns Subordinate Bribes Modestly",
    tip: "Nitrogen triple bond (N≡N) is extraordinarily strong (941 kJ/mol), making molecular nitrogen remarkably inert.",
    items: [
      { n: 7, s: "N", name: "Nitrogen", word: "New" },
      { n: 15, s: "P", name: "Phosphorus", word: "Police" },
      { n: 33, s: "As", name: "Arsenic", word: "Assigns" },
      { n: 51, s: "Sb", name: "Antimony", word: "Subordinate" },
      { n: 83, s: "Bi", name: "Bismuth", word: "Bribes" },
      { n: 115, s: "Mc", name: "Moscovium", word: "Modestly" }
    ]
  },
  {
    id: "g16",
    group: "Group 16 (Chalcogens / Oxygen Family)",
    block: "p-block",
    range: "#8 - #116",
    color: "#ef5350",
    hindi: "Old Scientists See Terrible Pollution Live",
    english: "Old Scientists See Terrible Pollution Live",
    tip: "Oxygen is the most abundant element by mass in Earth's crust (46.6%) and powers all aerobic respiration.",
    items: [
      { n: 8, s: "O", name: "Oxygen", word: "Old" },
      { n: 16, s: "S", name: "Sulfur", word: "Scientists" },
      { n: 34, s: "Se", name: "Selenium", word: "See" },
      { n: 52, s: "Te", name: "Tellurium", word: "Terrible" },
      { n: 84, s: "Po", name: "Polonium", word: "Pollution" },
      { n: 116, s: "Lv", name: "Livermorium", word: "Live" }
    ]
  },
  {
    id: "g17",
    group: "Group 17 (Halogens)",
    block: "p-block",
    range: "#9 - #117",
    color: "#26c6da",
    hindi: "First Class Biryani In Australia Today",
    english: "First Class Biryani In Australia Today",
    tip: "Fluorine (F) holds the highest electronegativity on the Pauling scale (3.98), aggressively attacking glass.",
    items: [
      { n: 9, s: "F", name: "Fluorine", word: "First" },
      { n: 17, s: "Cl", name: "Chlorine", word: "Class" },
      { n: 35, s: "Br", name: "Bromine", word: "Biryani" },
      { n: 53, s: "I", name: "Iodine", word: "In" },
      { n: 85, s: "At", name: "Astatine", word: "Australia" },
      { n: 117, s: "Ts", name: "Tennessine", word: "Today" }
    ]
  },
  {
    id: "g18",
    group: "Group 18 (Noble Gases)",
    block: "p-block",
    range: "#2 - #118",
    color: "#ba68c8",
    hindi: "He Never Arrived, Karen Xeroxed Rotten Oranges",
    english: "He Never Arrived, Karen Xeroxed Rotten Oranges",
    tip: "Full valence electron shells confer extreme chemical stability. Xenon can still form exotic fluorides like XeF4.",
    items: [
      { n: 2, s: "He", name: "Helium", word: "He" },
      { n: 10, s: "Ne", name: "Neon", word: "Never" },
      { n: 18, s: "Ar", name: "Argon", word: "Arrived" },
      { n: 36, s: "Kr", name: "Krypton", word: "Karen" },
      { n: 54, s: "Xe", name: "Xenon", word: "Xeroxed" },
      { n: 86, s: "Rn", name: "Radon", word: "Rotten" },
      { n: 118, s: "Og", name: "Oganesson", word: "Oranges" }
    ]
  },
  {
    id: "d3",
    group: "3d Transition Series (Sc to Zn, #21-#30)",
    block: "d-block",
    range: "#21 - #30",
    color: "#ff7043",
    hindi: "Scary Tiny Vicious Creatures Make Females Come Near Cute Zebras",
    english: "Scary Tiny Vicious Creatures Make Females Come Near Cute Zebras",
    tip: "Chromium [Ar] 3d5 4s1 and Copper [Ar] 3d10 4s1 possess exceptional half-filled and fully-filled 3d stability.",
    items: [
      { n: 21, s: "Sc", name: "Scandium", word: "Scary" },
      { n: 22, s: "Ti", name: "Titanium", word: "Tiny" },
      { n: 23, s: "V", name: "Vanadium", word: "Vicious" },
      { n: 24, s: "Cr", name: "Chromium", word: "Creatures" },
      { n: 25, s: "Mn", name: "Manganese", word: "Make" },
      { n: 26, s: "Fe", name: "Iron", word: "Females" },
      { n: 27, s: "Co", name: "Cobalt", word: "Come" },
      { n: 28, s: "Ni", name: "Nickel", word: "Near" },
      { n: 29, s: "Cu", name: "Copper", word: "Cute" },
      { n: 30, s: "Zn", name: "Zinc", word: "Zebras" }
    ]
  },
  {
    id: "d4",
    group: "4d Transition Series (Y to Cd, #39-#48)",
    block: "d-block",
    range: "#39 - #48",
    color: "#ffa726",
    hindi: "Yes Zebra Not Monkey Took Running Rhinoceros Past Aardvark Cage",
    english: "Yes Zebra Not Monkey Took Running Rhinoceros Past Aardvark Cage",
    tip: "Technetium (#43) is the lightest element without stable isotopes and is widely used in medical gamma diagnostics.",
    items: [
      { n: 39, s: "Y", name: "Yttrium", word: "Yes" },
      { n: 40, s: "Zr", name: "Zirconium", word: "Zebra" },
      { n: 41, s: "Nb", name: "Niobium", word: "Not" },
      { n: 42, s: "Mo", name: "Molybdenum", word: "Monkey" },
      { n: 43, s: "Tc", name: "Technetium", word: "Took" },
      { n: 44, s: "Ru", name: "Ruthenium", word: "Running" },
      { n: 45, s: "Rh", name: "Rhodium", word: "Rhinoceros" },
      { n: 46, s: "Pd", name: "Palladium", word: "Past" },
      { n: 47, s: "Ag", name: "Silver", word: "Aardvark" },
      { n: 48, s: "Cd", name: "Cadmium", word: "Cage" }
    ]
  },
  {
    id: "d5",
    group: "5d Transition Series (La, Hf to Hg, #57, #72-#80)",
    block: "d-block",
    range: "#57, #72 - #80",
    color: "#ffca28",
    hindi: "Lazy Horses Take Wild Rides On Irish Ponies And Horses",
    english: "Lazy Horses Take Wild Rides On Irish Ponies And Horses",
    tip: "Tungsten (W) has the highest melting point of all metals (3422°C). Osmium is the densest natural element (22.59 g/cm³).",
    items: [
      { n: 57, s: "La", name: "Lanthanum", word: "Lazy" },
      { n: 72, s: "Hf", name: "Hafnium", word: "Horses" },
      { n: 73, s: "Ta", name: "Tantalum", word: "Take" },
      { n: 74, s: "W", name: "Tungsten", word: "Wild" },
      { n: 75, s: "Re", name: "Rhenium", word: "Rides" },
      { n: 76, s: "Os", name: "Osmium", word: "On" },
      { n: 77, s: "Ir", name: "Iridium", word: "Irish" },
      { n: 78, s: "Pt", name: "Platinum", word: "Ponies" },
      { n: 79, s: "Au", name: "Gold", word: "And" },
      { n: 80, s: "Hg", name: "Mercury", word: "Horses" }
    ]
  },
  {
    id: "f4",
    group: "Lanthanides (4f Series, #58-#71)",
    block: "f-block",
    range: "#58 - #71",
    color: "#66bb6a",
    hindi: "Celebrated Princes Never Promised Sam European Gifts To Drive Hopes Even Towards You Looking",
    english: "Celebrated Princes Never Promised Sam European Gifts To Drive Hopes Even Towards You Looking",
    tip: "Lanthanide contraction causes 5d transition elements to possess atomic radii virtually identical to their 4d counterparts.",
    items: [
      { n: 58, s: "Ce", name: "Cerium", word: "Celebrated" },
      { n: 59, s: "Pr", name: "Praseodymium", word: "Princes" },
      { n: 60, s: "Nd", name: "Neodymium", word: "Never" },
      { n: 61, s: "Pm", name: "Promethium", word: "Promised" },
      { n: 62, s: "Sm", name: "Samarium", word: "Sam" },
      { n: 63, s: "Eu", name: "Europium", word: "European" },
      { n: 64, s: "Gd", name: "Gadolinium", word: "Gifts" },
      { n: 65, s: "Tb", name: "Terbium", word: "To" },
      { n: 66, s: "Dy", name: "Dysprosium", word: "Drive" },
      { n: 67, s: "Ho", name: "Holmium", word: "Hopes" },
      { n: 68, s: "Er", name: "Erbium", word: "Even" },
      { n: 69, s: "Tm", name: "Thulium", word: "Towards" },
      { n: 70, s: "Yb", name: "Ytterbium", word: "You" },
      { n: 71, s: "Lu", name: "Lutetium", word: "Looking" }
    ]
  },
  {
    id: "f5",
    group: "Actinides (5f Series, #90-#103)",
    block: "f-block",
    range: "#90 - #103",
    color: "#26a69a",
    hindi: "Three Pure Urchins Never Plundered America; Calm Bankers Chalked Few Magnificent New Laws",
    english: "Three Pure Urchins Never Plundered America; Calm Bankers Chalked Few Magnificent New Laws",
    tip: "All actinides are radioactive. Uranium-235 and Plutonium-239 are fissile fuels powering nuclear energy.",
    items: [
      { n: 90, s: "Th", name: "Thorium", word: "Three" },
      { n: 91, s: "Pa", name: "Protactinium", word: "Pure" },
      { n: 92, s: "U", name: "Uranium", word: "Urchins" },
      { n: 93, s: "Np", name: "Neptunium", word: "Never" },
      { n: 94, s: "Pu", name: "Plutonium", word: "Plundered" },
      { n: 95, s: "Am", name: "Americium", word: "America" },
      { n: 96, s: "Cm", name: "Curium", word: "Calm" },
      { n: 97, s: "Bk", name: "Berkelium", word: "Bankers" },
      { n: 98, s: "Cf", name: "Californium", word: "Chalked" },
      { n: 99, s: "Es", name: "Einsteinium", word: "Few" },
      { n: 100, s: "Fm", name: "Fermium", word: "Magnificent" },
      { n: 101, s: "Md", name: "Mendelevium", word: "New" },
      { n: 102, s: "No", name: "Nobelium", word: "Laws" },
      { n: 103, s: "Lr", name: "Lawrencium", word: "Right" }
    ]
  },
  {
    id: "p2",
    group: "Period 2 Elements (Li to Ne)",
    block: "p-block",
    range: "#3 - #10",
    color: "#ab47bc",
    hindi: "Little Betty Brown Came Near Our Friend Nelly",
    english: "Little Betty Brown Came Near Our Friend Nelly",
    tip: "Period 2 elements strictly obey the octet rule because of the absence of d-orbitals in their valence shell.",
    items: [
      { n: 3, s: "Li", name: "Lithium", word: "Little" },
      { n: 4, s: "Be", name: "Beryllium", word: "Betty" },
      { n: 5, s: "B", name: "Boron", word: "Brown" },
      { n: 6, s: "C", name: "Carbon", word: "Came" },
      { n: 7, s: "N", name: "Nitrogen", word: "Near" },
      { n: 8, s: "O", name: "Oxygen", word: "Our" },
      { n: 9, s: "F", name: "Fluorine", word: "Friend" },
      { n: 10, s: "Ne", name: "Neon", word: "Nelly" }
    ]
  },
  {
    id: "p3",
    group: "Period 3 Elements (Na to Ar)",
    block: "p-block",
    range: "#11 - #18",
    color: "#42a5f5",
    hindi: "Naughty Maggie Always Sips Pepsi Sweet Cola And Apples",
    english: "Naughty Maggie Always Sips Pepsi Sweet Cola And Apples",
    tip: "Period 3 elements can expand their octet using low-lying vacant 3d orbitals (e.g. forming SF6, PCl5).",
    items: [
      { n: 11, s: "Na", name: "Sodium", word: "Naughty" },
      { n: 12, s: "Mg", name: "Magnesium", word: "Maggie" },
      { n: 13, s: "Al", name: "Aluminium", word: "Always" },
      { n: 14, s: "Si", name: "Silicon", word: "Sips" },
      { n: 15, s: "P", name: "Phosphorus", word: "Pepsi" },
      { n: 16, s: "S", name: "Sulfur", word: "Sweet" },
      { n: 17, s: "Cl", name: "Chlorine", word: "Cola" },
      { n: 18, s: "Ar", name: "Argon", word: "Apples" }
    ]
  }
];

function getMnemonicForElement(atomicNum) {
  for (var i = 0; i < DESI_MNEMONICS.length; i++) {
    var g = DESI_MNEMONICS[i];
    for (var j = 0; j < g.items.length; j++) {
      if (g.items[j].n === atomicNum) {
        return {
          groupId: g.id,
          groupTitle: g.group,
          hindi: g.hindi,
          english: g.english,
          tip: g.tip,
          elementWord: g.items[j].word,
          item: g.items[j],
          color: g.color,
          items: g.items
        };
      }
    }
  }
  return null;
}

function shareElementTrick(el, m) {
  if (!m) m = getMnemonicForElement(el.n);
  if (!m) return;
  var shareText = "🔥 LabCraft Desi Chemistry Trick!\n\n" +
    "📌 " + m.groupTitle + ":\n" +
    "👉 \"" + m.hindi + "\"\n\n" +
    "📍 \"" + m.elementWord + "\" = #" + el.n + " " + el.s + " (" + el.name + ")\n\n" +
    "💡 Pro-Tip: " + m.tip + "\n\n" +
    "🧪 Easy ways to memorize the Periodic Table & 50+ Chemistry experiments in LabCraft!\n" +
    "Play LabCraft here: https://play.google.com/store/apps/details?id=com.royals.labcraft";
  shareToSocial(shareText, "Periodic Table Desi Trick: " + el.name);
}

function shareGroupTrick(g) {
  var breakdown = g.items.map(function(it){ return it.word + " (" + it.s + " #" + it.n + ")"; }).join(" • ");
  var shareText = "🧠 Periodic Table Desi Trick (NEET / JEE / Boards):\n\n" +
    "📌 " + g.group + "\n" +
    "👉 \"" + g.hindi + "\"\n\n" +
    "🔍 Breakdown:\n" + breakdown + "\n\n" +
    "💡 Tip: " + g.tip + "\n\n" +
    "🧪 Free Lab & 118 Elements Simulator - LabCraft:\nhttps://play.google.com/store/apps/details?id=com.royals.labcraft";
  shareToSocial(shareText, "Periodic Table Desi Trick: " + g.group);
}



/* ═══ DESI MNEMONICS & TRICKS MODAL (VIRAL NEET/JEE) ═══ */
function DesiMnemonicsModal(props) {
  var T = props.T || themeStyles("dark");
  var onClose = props.onClose;
  var onSelectElement = props.onSelectElement;

  var [tab, setTab] = useState("browse"); // "browse" or "quiz"
  var [blockFilter, setBlockFilter] = useState("All");
  var [search, setSearch] = useState("");
  var [toast, setToast] = useState(null);
  var toastTimer = useRef(null);

  function triggerToast(msg) {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(function() { setToast(null); }, 2500);
  }

  // Quiz Engine
  var [quizRound, setQuizRound] = useState(0);
  var [quizQuestions, setQuizQuestions] = useState([]);
  var [qIdx, setQIdx] = useState(0);
  var [selectedAns, setSelectedAns] = useState(null);
  var [isAnswered, setIsAnswered] = useState(false);
  var [score, setScore] = useState(0);
  var [streak, setStreak] = useState(0);
  var [isFinished, setIsFinished] = useState(false);

  function buildQuiz() {
    var questions = [];
    var shuffledGroups = DESI_MNEMONICS.slice().sort(function() { return 0.5 - Math.random(); });
    for (var i = 0; i < Math.min(5, shuffledGroups.length); i++) {
      var g = shuffledGroups[i];
      var it = g.items[Math.floor(Math.random() * g.items.length)];
      var el = EL.find(function(e) { return e.n === it.n; }) || { s: it.s, name: it.name, n: it.n };
      
      // 3 random distractors
      var distractors = [];
      var used = {};
      used[it.n] = true;
      while (distractors.length < 3) {
        var r = EL[Math.floor(Math.random() * EL.length)];
        if (!used[r.n]) {
          used[r.n] = true;
          distractors.push(r.s + " - " + r.name + " (#" + r.n + ")");
        }
      }
      var correctStr = el.s + " - " + el.name + " (#" + el.n + ")";
      var allOpts = distractors.concat([correctStr]).sort(function() { return 0.5 - Math.random(); });
      var correctIdx = allOpts.indexOf(correctStr);

      questions.push({
        groupTitle: g.group,
        hindi: g.hindi,
        word: it.word,
        el: el,
        options: allOpts,
        correctIdx: correctIdx,
        tip: g.tip
      });
    }
    setQuizQuestions(questions);
    setQIdx(0);
    setSelectedAns(null);
    setIsAnswered(false);
    setScore(0);
    setStreak(0);
    setIsFinished(false);
    setQuizRound(function(r) { return r + 1; });
  }

  useEffect(function() {
    if (tab === "quiz" && quizQuestions.length === 0) {
      buildQuiz();
    }
  }, [tab]);

  function handleAnswer(optIdx) {
    if (isAnswered) return;
    setSelectedAns(optIdx);
    setIsAnswered(true);
    var q = quizQuestions[qIdx];
    if (optIdx === q.correctIdx) {
      setScore(function(s) { return s + 1; });
      setStreak(function(st) { return st + 1; });
      playBeep("achievement");
      triggerHaptic("achievement");
    } else {
      setStreak(0);
      playBeep("plop");
      triggerHaptic("tick");
    }
  }

  function handleNextQuestion() {
    if (qIdx + 1 < quizQuestions.length) {
      setQIdx(qIdx + 1);
      setSelectedAns(null);
      setIsAnswered(false);
      playBeep("tick");
    } else {
      setIsFinished(true);
      playBeep("mole_celebration");
      triggerHaptic("achievement");
    }
  }

  var filteredMnemonics = useMemo(function() {
    return DESI_MNEMONICS.filter(function(m) {
      if (blockFilter !== "All" && m.block !== blockFilter) return false;
      if (search) {
        var s = search.toLowerCase();
        var matchGroup = m.group.toLowerCase().indexOf(s) !== -1;
        var matchHindi = m.hindi.toLowerCase().indexOf(s) !== -1;
        var matchEng = m.english.toLowerCase().indexOf(s) !== -1;
        var matchItem = m.items.some(function(it) {
          return it.word.toLowerCase().indexOf(s) !== -1 ||
                 it.s.toLowerCase().indexOf(s) !== -1 ||
                 it.name.toLowerCase().indexOf(s) !== -1 ||
                 String(it.n) === s;
        });
        return matchGroup || matchHindi || matchEng || matchItem;
      }
      return true;
    });
  }, [blockFilter, search]);

  var BLOCKS = ["All", "s-block", "p-block", "d-block", "f-block", "Periods"];

  return (
    <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,.88)",zIndex:1000,display:"flex",alignItems:"center",justifyContent:"center",padding:10 }} onClick={onClose}>
      <div onClick={function(e){e.stopPropagation();}} style={{ background:T.isLight?"#fff":"#0c1017",border:"2px solid #ff4081",borderRadius:16,padding:"14px 12px",maxWidth:440,width:"100%",maxHeight:"90vh",display:"flex",flexDirection:"column",position:"relative",boxShadow:"0 8px 32px rgba(255,64,129,.25)" }}>
        
        {/* Floating Toast Notification */}
        {toast && (
          <div style={{ position:"absolute",top:14,left:"50%",transform:"translateX(-50%)",background:"#00e676",color:"#000",padding:"6px 14px",borderRadius:20,fontSize:11,fontWeight:900,boxShadow:"0 4px 16px rgba(0,230,118,.4)",zIndex:1100,display:"flex",alignItems:"center",gap:6,whiteSpace:"nowrap",animation:"float 0.3s ease-out" }}>
            <span>✅</span> {toast}
          </div>
        )}

        {/* Modal Header */}
        <div style={{ display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:8 }}>
          <div>
            <div style={{ display:"flex",alignItems:"center",gap:6 }}>
              <span style={{ fontSize:20 }}>🧠</span>
              <span style={{ fontSize:15,fontWeight:900,color:"#ff4081",letterSpacing:0.8 }}>PERIODIC TABLE MNEMONIC VAULT</span>
              <span style={{ fontSize:11,background:"linear-gradient(135deg,#ff4081,#ff1744)",color:"#fff",padding:"1px 6px",borderRadius:10,fontWeight:900 }}>VIRAL</span>
            </div>
            <div style={{ fontSize:11,color:T.textDim,marginTop:2 }}>
              118 Elements Memory Mnemonics • High-Yield Chemistry Shortcuts
            </div>
          </div>
          <button aria-label="Close" onClick={onClose} style={{ background:T.surfaceAlt,border:"none",borderRadius:8,width:28,height:28,color:T.textDim,fontSize:16,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center" }}>✕</button>
        </div>

        {/* Tabs: Browse vs Quiz */}
        <div style={{ display:"flex",background:T.surfaceAlt,padding:3,borderRadius:10,gap:4,marginBottom:8,border:"1px solid "+T.borderSoft }}>
          <button
            onClick={function(){setTab("browse");playBeep("tick");}}
            style={{ flex:1,padding:"7px 0",borderRadius:8,border:"none",fontSize:12,fontWeight:800,cursor:"pointer",fontFamily:"inherit",background:tab==="browse"?"linear-gradient(135deg,#ff4081,#e91e63)":"transparent",color:tab==="browse"?"#fff":T.textDim,display:"flex",alignItems:"center",justifyContent:"center",gap:5 }}
          >
            <span>📖</span>
            <span>Mnemonic Bank ({filteredMnemonics.length})</span>
          </button>
          <button
            onClick={function(){setTab("quiz");playBeep("tick");}}
            style={{ flex:1,padding:"7px 0",borderRadius:8,border:"none",fontSize:12,fontWeight:800,cursor:"pointer",fontFamily:"inherit",background:tab==="quiz"?"linear-gradient(135deg,#00e676,#00b248)":"transparent",color:tab==="quiz"?"#000":T.textDim,display:"flex",alignItems:"center",justifyContent:"center",gap:5 }}
          >
            <span>🎯</span>
            <span>Mnemonic Quiz Challenge</span>
          </button>
        </div>

        {/* ═══ TAB 1: BROWSE TRICKS ═══ */}
        {tab === "browse" && (
          <div style={{ display:"flex",flexDirection:"column",overflow:"hidden",flex:1 }}>
            
            {/* Search Input */}
            <input
              value={search}
              onChange={function(e){setSearch(e.target.value);}}
              placeholder="Search mnemonic word, symbol, or group (e.g. Beer, Na, Halogens)..."
              style={{ width:"100%",padding:"7px 10px",borderRadius:8,border:"1px solid "+T.headerBorder,background:T.surfaceAlt,color:T.text,fontSize:12,fontFamily:"inherit",outline:"none",marginBottom:6 }}
            />

            {/* Block Category Pills */}
            <div style={{ flexShrink:0,display:"flex",gap:4,overflowX:"auto",paddingBottom:4,marginBottom:8 }}>
              {BLOCKS.map(function(blk) {
                var on = blockFilter === blk;
                return (
                  <button
                    key={blk}
                    onClick={function(){setBlockFilter(blk);playBeep("tick");}}
                    style={{ padding:"4px 9px",borderRadius:12,fontSize:11,fontWeight:800,fontFamily:"inherit",cursor:"pointer",whiteSpace:"nowrap",background:on?"rgba(255,64,129,.2)":T.surfaceAlt,border:"1px solid "+(on?"#ff4081":T.borderSoft),color:on?"#ff4081":T.textDim }}
                  >
                    {blk}
                  </button>
                );
              })}
            </div>

            {/* Scrollable Cards Container */}
            <div style={{ overflowY:"auto",paddingRight:2,display:"flex",flexDirection:"column",gap:8 }}>
              {filteredMnemonics.map(function(m) {
                return (
                  <div key={m.id} style={{ background:T.isLight?"#f8f9fa":"#131722",border:"1px solid "+(m.color+"44"),borderRadius:12,padding:10,borderLeft:"4px solid "+m.color }}>
                    
                    {/* Card Top Row */}
                    <div style={{ display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:4 }}>
                      <div>
                        <div style={{ fontSize:11,fontWeight:900,color: (T.isLight && (m.color === "#ffd600" || m.color === "#ffca28")) ? "#b45309" : m.color }}>{m.group}</div>
                        <div style={{ fontSize:11,color:T.textDim }}>{m.range} • {m.block}</div>
                      </div>
                      <div style={{ display:"flex",gap:4 }}>
                        <button
                          onClick={function(){speakMnemonic(m.hindi);playBeep("tick");triggerToast("Speaking trick aloud... 🔊");}}
                          title="Listen with Audio"
                          style={{ background:T.surfaceAlt,border:"1px solid "+T.borderSoft,borderRadius:6,padding:"3px 7px",fontSize:11,cursor:"pointer",color:T.text }}
                        >
                          🔊 Listen
                        </button>
                        <button
                          onClick={function(){shareGroupTrick(m);triggerToast("Mnemonic copied! Ready to share 🚀");}}
                          title="Share to WhatsApp"
                          style={{ background:"rgba(0,230,118,.15)",border:"1px solid rgba(0,230,118,.4)",borderRadius:6,padding:"3px 8px",fontSize:11,fontWeight:900,color:"#00e676",cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",gap:3 }}
                        >
                          <span>📤</span>
                          <span>Share</span>
                        </button>
                      </div>
                    </div>

                    {/* Hindi Main Mnemonic */}
                    <div style={{ fontSize:15,fontWeight:900,color: T.isLight ? "#92400e" : "#ffd700",marginBottom:4,lineHeight:1.3 }}>
                      "{m.hindi}"
                    </div>

                    {/* English / Alternative Mnemonic */}
                    {m.english && (
                      <div style={{ fontSize:11,color:T.textDim,fontStyle:"italic",marginBottom:6 }}>
                        English: {m.english}
                      </div>
                    )}

                    {/* Element Breakdown Chips */}
                    <div style={{ display:"flex",flexWrap:"wrap",gap:4,marginBottom:6 }}>
                      {m.items.map(function(it) {
                        return (
                          <div
                            key={it.n}
                            onClick={function(){
                              var elObj = EL.find(function(e){ return e.n === it.n; });
                              if (elObj && typeof onSelectElement === "function") {
                                onSelectElement(elObj);
                              }
                            }}
                            title={"Click to view #" + it.n + " " + it.name}
                            style={{ background:T.surfaceAlt,border:"1px solid "+T.borderSoft,borderRadius:6,padding:"3px 6px",fontSize:11,cursor:"pointer",display:"flex",flexDirection:"column",alignItems:"center",minWidth:36 }}
                          >
                            <span style={{ fontWeight:900,color:"#00e676",fontSize:11 }}>{it.word}</span>
                            <span style={{ fontSize:11,color:T.textDim,fontWeight:700 }}>{it.s} #{it.n}</span>
                          </div>
                        );
                      })}
                    </div>

                    {/* Exam Pro-Tip */}
                    <div style={{ fontSize:11,color:T.text,background: T.isLight ? "rgba(245,158,11,.1)" : "rgba(255,215,0,.06)",border:"1px solid "+(T.isLight ? "rgba(217,119,6,.3)" : "rgba(255,215,0,.15)"),borderRadius:6,padding:"4px 7px",lineHeight:1.4 }}>
                      💡 <strong style={{ color: T.isLight ? "#92400e" : "#ffd700" }}>NEET/Exam Tip:</strong> {m.tip}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ═══ TAB 2: TRICK QUIZ CHALLENGE ═══ */}
        {tab === "quiz" && (
          <div style={{ display:"flex",flexDirection:"column",flex:1,overflowY:"auto" }}>
            {!isFinished && quizQuestions.length > 0 && (
              <div>
                {/* Quiz Header Bar */}
                <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8,background:T.surfaceAlt,borderRadius:8,padding:"6px 10px",border:"1px solid "+T.borderSoft }}>
                  <div style={{ fontSize:11,fontWeight:800,color:T.text }}>
                    Question <span style={{ color:"#00e676" }}>{qIdx + 1}</span> / {quizQuestions.length}
                  </div>
                  <div style={{ display:"flex",gap:8,fontSize:11,fontWeight:800 }}>
                    <span>Score: <strong style={{ color:"#00e676" }}>{score}</strong></span>
                    <span>🔥 Streak: <strong style={{ color: T.isLight ? "#92400e" : "#ffd700" }}>{streak}</strong></span>
                  </div>
                </div>

                {/* Progress bar */}
                <div style={{ height:4,borderRadius:2,background:T.surfaceAlt,marginBottom:12,overflow:"hidden" }}>
                  <div style={{ height:"100%",background:"linear-gradient(90deg,#ff4081,#00e676)",width:(((qIdx + 1) / quizQuestions.length) * 100) + "%",transition:"width 0.3s ease" }}/>
                </div>

                {/* Question Box */}
                {quizQuestions[qIdx] && (function(){
                  var q = quizQuestions[qIdx];
                  return (
                    <div>
                      <div style={{ background:T.isLight?"#f5f5f5":"#161c28",border:"1.5px solid rgba(255,64,129,.35)",borderRadius:12,padding:12,marginBottom:12 }}>
                        <div style={{ fontSize:11,color:"#ff4081",fontWeight:800,marginBottom:3 }}>{q.groupTitle}</div>
                        <div style={{ fontSize:12,color:T.textDim,fontStyle:"italic",marginBottom:8 }}>"{q.hindi}"</div>
                        <div style={{ fontSize:14,fontWeight:900,color:T.text,lineHeight:1.4 }}>
                          In this mnemonic, which chemical element does <span style={{ color: T.isLight ? "#92400e" : "#ffd700", background: T.isLight ? "rgba(245,158,11,.2)" : "rgba(255,215,0,.15)", padding:"2px 8px", borderRadius:4, fontWeight:900 }}>"{q.word}"</span> represent?
                        </div>
                      </div>

                      {/* 4 Options */}
                      <div style={{ display:"grid",gridTemplateColumns:"1fr",gap:6,marginBottom:10 }}>
                        {q.options.map(function(opt, oIdx) {
                          var bg = T.surfaceAlt;
                          var brd = T.borderSoft;
                          var txt = T.text;
                          if (isAnswered) {
                            if (oIdx === q.correctIdx) {
                              bg = "rgba(0,230,118,.2)";
                              brd = "#00e676";
                              txt = "#00e676";
                            } else if (oIdx === selectedAns) {
                              bg = "rgba(255,23,68,.2)";
                              brd = "#ff1744";
                              txt = "#ff5252";
                            }
                          }
                          return (
                            <button
                              key={oIdx}
                              onClick={function(){ handleAnswer(oIdx); }}
                              disabled={isAnswered}
                              style={{ padding:"10px 12px",borderRadius:8,fontSize:12,fontWeight:700,fontFamily:"inherit",cursor:isAnswered?"default":"pointer",textAlign:"left",background:bg,border:"1.5px solid "+brd,color:txt,display:"flex",alignItems:"center",gap:8 }}
                            >
                              <span style={{ width:20,height:20,borderRadius:"50%",background:"rgba(255,255,255,.08)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,fontWeight:900 }}>
                                {String.fromCharCode(65 + oIdx)}
                              </span>
                              <span style={{ flex:1 }}>{opt}</span>
                              {isAnswered && oIdx === q.correctIdx && <span>✅</span>}
                              {isAnswered && oIdx === selectedAns && oIdx !== q.correctIdx && <span>❌</span>}
                            </button>
                          );
                        })}
                      </div>

                      {/* Explanation when answered */}
                      {isAnswered && (
                        <div style={{ background:"rgba(0,230,118,.08)",border:"1px solid rgba(0,230,118,.25)",borderRadius:8,padding:"8px 10px",marginBottom:10 }}>
                          <div style={{ fontSize:11,fontWeight:900,color:"#00e676",marginBottom:2 }}>
                            {selectedAns === q.correctIdx ? "🎉 Correct Answer!" : "❌ Incorrect Answer!"}
                          </div>
                          <div style={{ fontSize:11,color:T.text,lineHeight:1.3 }}>
                            "{q.word}" stands for <strong>{q.el.s} ({q.el.name}, #{q.el.n})</strong>.
                          </div>
                          <div style={{ fontSize:11,color:T.textDim,marginTop:4 }}>
                            💡 {q.tip}
                          </div>
                        </div>
                      )}

                      {/* Next Question Button */}
                      {isAnswered && (
                        <button
                          onClick={handleNextQuestion}
                          style={{ width:"100%",padding:"11px 0",background:"linear-gradient(135deg,#00e676,#00b248)",border:"none",borderRadius:8,color:"#000",fontSize:13,fontWeight:900,cursor:"pointer",fontFamily:"inherit",letterSpacing:1 }}
                        >
                          {qIdx + 1 < quizQuestions.length ? "Next Question ➔" : "View Results 🏆"}
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Quiz Finished Screen */}
            {isFinished && (
              <div style={{ textAlign:"center",padding:"16px 8px" }}>
                <div style={{ fontSize:52,marginBottom:8 }}>
                  {score === 5 ? "🏆" : score >= 3 ? "⚡" : "📚"}
                </div>
                <div style={{ fontSize:18,fontWeight:900,color:score===5?"#ffd700":"#00e676",letterSpacing:1,marginBottom:4 }}>
                  {score === 5 ? "🔥 MNEMONIC MASTER (Perfect 5/5)!" : score >= 3 ? "Great Score!" : "Keep Practicing!"}
                </div>
                <div style={{ fontSize:13,color:T.textDim,marginBottom:16 }}>
                  You answered <strong style={{ color:"#00e676",fontSize:16 }}>{score}</strong> out of 5 correctly!
                </div>

                {/* 1-Click WhatsApp Score Share */}
                <button
                  onClick={function(){
                    var shareMsg = "I scored " + score + "/5 on the LabCraft Periodic Table Quiz! 🧪\n" +
                      "Can you beat my score on the LabCraft Periodic Table Mnemonic Challenge?\n" +
                      "Accept the challenge & try it free:\nhttps://play.google.com/store/apps/details?id=com.royals.labcraft";
                    shareToSocial(shareMsg, "LabCraft Quiz Score");
                    triggerToast("WhatsApp share message copied! 🚀");
                  }}
                  style={{ width:"100%",padding:"12px 0",background:"linear-gradient(135deg,#25D366,#128C7E)",border:"none",borderRadius:10,color:"#fff",fontSize:13,fontWeight:900,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:8,marginBottom:8,boxShadow:"0 4px 16px rgba(37,211,102,.3)" }}
                >
                  <span style={{ fontSize:16 }}>💬</span>
                  <span>Challenge Friends on WhatsApp</span>
                </button>

                {/* Play Again */}
                <button
                  onClick={buildQuiz}
                  style={{ width:"100%",padding:"10px 0",background:T.surfaceAlt,border:"1px solid "+T.borderSoft,borderRadius:10,color:T.text,fontSize:12,fontWeight:800,cursor:"pointer",fontFamily:"inherit" }}
                >
                  🔄 Play Quiz Again
                </button>
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  );
}


/* ═══ PERIODIC TABLE VIEW ═══ */
function PTView(props) {
  var T = props.T || themeStyles("dark");
  var [sel, setSel] = useState(null);
  var [search, setSearch] = useState("");
  var [catF, setCatF] = useState(null);
  var [colorMode, setColorMode] = useState("category");
  var [compareMode, setCompareMode] = useState(false);
  var [compare, setCompare] = useState([]);
  var [showCompare, setShowCompare] = useState(false);
  var [showTrends, setShowTrends] = useState(false);
  var [showFlashcards, setShowFlashcards] = useState(false);
  var [showMnemonics, setShowMnemonics] = useState(false);
  var [trendProp, setTrendProp] = useState("en");

  var selRef = useRef(sel);
  var showCompareRef = useRef(showCompare);
  var showTrendsRef = useRef(showTrends);
  var showFlashcardsRef = useRef(showFlashcards);
  var showMnemonicsRef = useRef(showMnemonics);
  var compareModeRef = useRef(compareMode);
  var compareLenRef = useRef(compare.length);
  var catFRef = useRef(catF);
  var searchRef = useRef(search);
  useEffect(function() { selRef.current = sel; }, [sel]);
  useEffect(function() { showCompareRef.current = showCompare; }, [showCompare]);
  useEffect(function() { showTrendsRef.current = showTrends; }, [showTrends]);
  useEffect(function() { showFlashcardsRef.current = showFlashcards; }, [showFlashcards]);
  useEffect(function() { showMnemonicsRef.current = showMnemonics; }, [showMnemonics]);
  useEffect(function() { compareModeRef.current = compareMode; }, [compareMode]);
  useEffect(function() { compareLenRef.current = compare.length; }, [compare.length]);
  useEffect(function() { catFRef.current = catF; }, [catF]);
  useEffect(function() { searchRef.current = search; }, [search]);

  useEffect(function() {
    return window.pushBackHandler(function() {
      if (showMnemonicsRef.current) { setShowMnemonics(false); return true; }
      if (showFlashcardsRef.current) { setShowFlashcards(false); return true; }
      if (showTrendsRef.current) { setShowTrends(false); return true; }
      if (showCompareRef.current) { setShowCompare(false); return true; }
      if (selRef.current) { setSel(null); return true; }
      if (compareModeRef.current && compareLenRef.current > 0) { setCompare([]); return true; }
      if (compareModeRef.current) { setCompareMode(false); return true; }
      if (catFRef.current) { setCatF(null); return true; }
      if (searchRef.current) { setSearch(""); return true; }
      return false;
    });
  }, []);

  var highlighted = null;
  if (search) {
    var s = search.toLowerCase();
    highlighted = {};
    EL.forEach(function(e) { if (e.name.toLowerCase().indexOf(s)!==-1 || e.s.toLowerCase().indexOf(s)!==-1 || String(e.n)===search) highlighted[e.n]=true; });
  } else if (catF) {
    highlighted = {};
    EL.forEach(function(e) { if (e.cat === catF) highlighted[e.n] = true; });
  }

  function getColor(el) {
    if (colorMode === "category") return CC[el.cat] || "#666";
    var prop = COLOR_PROPS[colorMode];
    if (!prop || !prop.get) return CC[el.cat] || "#666";
    return heatColor(prop.get(el), prop.min, prop.max);
  }

  function handleClick(el) {
    playBeep("tick");
    if (compareMode) {
      setCompare(function(prev) {
        if (prev.find(function(p){return p.n===el.n})) return prev.filter(function(p){return p.n!==el.n});
        if (prev.length >= 2) return [prev[1], el];
        var next = prev.concat(el);
        if (next.length === 2) setTimeout(function(){setShowCompare(true)}, 150);
        return next;
      });
    } else {
      setSel(el);
    }
  }

  var compareIds = {};
  compare.forEach(function(e){compareIds[e.n]=true});

  var cells = [];
  for (var row = 1; row <= 10; row++) {
    for (var col = 1; col <= 18; col++) {
      if (row === 6 && col === 3) {
        cells.push({ key: row+"-"+col, marker: "La-Lu", cat: "Lanthanide" });
      } else if (row === 7 && col === 3) {
        cells.push({ key: row+"-"+col, marker: "Ac-Lr", cat: "Actinide" });
      } else {
        var el = null;
        for (var i = 0; i < EL.length; i++) { if (EL[i].row === row && EL[i].col === col) { el = EL[i]; break; } }
        cells.push({ key: row+"-"+col, el: el });
      }
    }
  }

  var activeProp = COLOR_PROPS[colorMode];

  return (
    <div style={{ padding: "10px 8px", paddingBottom: 90 }}>
      <input value={search} onChange={function(e){setSearch(e.target.value)}} placeholder="Search element by name, symbol, or #..." style={{ width:"100%",padding:"8px 12px",borderRadius:8,border:"1px solid "+T.headerBorder,background:T.surfaceAlt,color:T.text,fontSize:14,fontFamily:"inherit",outline:"none",marginBottom:6 }} />

      <div style={{ display:"flex",gap:4,marginBottom:6 }}>
        <button onClick={function(){setCompareMode(!compareMode);if(compareMode)setCompare([])}} style={{ flex:1,padding:"6px 4px",borderRadius:6,fontSize:11,fontWeight:700,fontFamily:"inherit",cursor:"pointer",background:compareMode?"rgba(0,230,118,.12)":T.surfaceAlt,border:"1px solid "+(compareMode?"rgba(0,230,118,.4)":T.headerBorder),color:compareMode?"#00e676":T.textDim }}>{compareMode?"⚖ COMPARE ("+compare.length+"/2)":"⚖ Compare"}</button>
        <button onClick={function(){setShowTrends(true);playBeep("tick");}} style={{ flex:1,padding:"6px 4px",borderRadius:6,fontSize:11,fontWeight:700,fontFamily:"inherit",cursor:"pointer",background:T.surfaceAlt,border:"1px solid "+T.headerBorder,color:"#40c4ff" }}>📈 Trends</button>
                <button onClick={function(){setShowMnemonics(true);playBeep("tick");}} style={{ flex:1.3,padding:"6px 4px",borderRadius:6,fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit",background:"linear-gradient(135deg,rgba(255,64,129,.18),rgba(255,145,0,.18))",border:"1.5px solid rgba(255,64,129,.5)",color:"#ff4081",boxShadow:"0 2px 8px rgba(255,64,129,.2)",display:"flex",alignItems:"center",justifyContent:"center",gap:3 }}>
          <span>🧠</span>
          <span>Mnemonics</span>
          <span style={{ fontSize:11,background:"#ff1744",color:"#fff",padding:"1px 4px",borderRadius:4,fontWeight:900,letterSpacing:0.5 }}>VIRAL</span>
        </button>
        <button onClick={function(){setShowFlashcards(true);playBeep("tick");}} style={{ flex:1.2,padding:"6px 2px",borderRadius:6,fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit",background:"rgba(255,215,0,.1)",border:"1px solid rgba(255,215,0,.35)",color:"#ffd700" }}>🗂️ Flashcards</button>
        {compareMode && compare.length>0 && <button onClick={function(){setCompare([])}} style={{ padding:"6px 8px",borderRadius:6,fontSize:11,fontWeight:700,fontFamily:"inherit",cursor:"pointer",background:"rgba(255,80,80,.08)",border:"1px solid rgba(255,80,80,.25)",color:"#ef5350" }}>Clear</button>}
      </div>

      <div style={{ display:"flex",alignItems:"center",gap:4,marginBottom:6,flexWrap:"wrap" }}>
        <span style={{ fontSize:12,color:T.textDim,fontWeight:800,letterSpacing:0.5 }}>SCALE:</span>
        {Object.keys(COLOR_PROPS).map(function(k) {
          var on = colorMode === k;
          return <button key={k} onClick={function(){setColorMode(k)}} style={{ padding:"5px 10px",borderRadius:12,fontSize:12,fontWeight:700,fontFamily:"inherit",cursor:"pointer",background:on?"rgba(64,196,255,.15)":T.surfaceAlt,border:"1px solid "+(on?"rgba(64,196,255,.4)":T.headerBorder),color:on?"#40c4ff":T.textDim,whiteSpace:"nowrap" }}>{COLOR_PROPS[k].label}</button>;
        })}
      </div>

      {colorMode !== "category" && activeProp && (
        <div style={{ marginBottom:6,padding:"5px 7px",background:T.surfaceAlt,borderRadius:6,border:"1px solid "+T.headerBorder }}>
          <div style={{ display:"flex",justifyContent:"space-between",fontSize:11,color:T.textDim,fontWeight:700,marginBottom:3 }}>
            <span>{activeProp.min}{activeProp.unit}</span>
            <span style={{ color:T.text }}>{activeProp.label}</span>
            <span>{activeProp.max}{activeProp.unit}</span>
          </div>
          <div style={{ height:6,borderRadius:3,background:"linear-gradient(90deg,hsl(240,75%,50%),hsl(180,75%,50%),hsl(120,75%,50%),hsl(60,75%,50%),hsl(0,75%,50%))" }}/>
        </div>
      )}

      <div style={{ display:"flex",flexWrap:"wrap",gap:4,marginBottom:8 }}>
        {Object.keys(CC).map(function(c) {
          return <button key={c} onClick={function(){setCatF(catF===c?null:c)}} style={{ padding:"5px 10px",borderRadius:12,fontSize:11,fontWeight:700,fontFamily:"inherit",cursor:"pointer",background:catF===c?CC[c]+"33":T.surfaceAlt,border:"1px solid "+(catF===c?CC[c]+"66":T.borderSoft),color:catF===c?CC[c]:T.textDim }}>{c}</button>;
        })}
      </div>

      <div style={{ overflowX:"auto",paddingBottom:6 }}>
        <div style={{ display:"grid",gridTemplateColumns:"repeat(18,1fr)",gap:1.5,minWidth:684 }}>
          {cells.map(function(cell) {
            if (cell.marker) {
              var mc = CC[cell.cat];
              return <button key={cell.key} onClick={function(){setCatF(catF===cell.cat?null:cell.cat)}} style={{ aspectRatio:"1",minWidth:0,borderRadius:3,display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,fontFamily:"inherit",cursor:"pointer",background:mc+"22",border:"1px solid "+mc+"33",color:mc,padding:0 }}>{cell.marker}</button>;
            }
            if (!cell.el) return <div key={cell.key} style={{ aspectRatio:"1" }} />;
            var e = cell.el;
            var dim = highlighted && !highlighted[e.n];
            var c = getColor(e);
            var picked = compareIds[e.n];
            var heatMode = colorMode !== "category";
            var bg, brd, txt;
            if (dim) { bg = T.surfaceAlt; brd = T.borderSoft; txt = T.textMute; }
            else if (heatMode) { bg = c; brd = c; txt = "#fff"; }
            else { bg = c+"18"; brd = c + (T.isLight ? "66" : "44"); txt = T.isLight ? (c === "#ffd600" || c === "#ffea00" ? "#b45309" : c === "#00e5ff" ? "#00838f" : c) : c; }
            return <button key={cell.key} onClick={function(){handleClick(e)}} style={{ aspectRatio:"1",minWidth:0,borderRadius:3,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",fontFamily:"inherit",padding:0,cursor:"pointer",background:bg,border:(picked?"2px solid #00e676":"1px solid "+brd),opacity:dim?0.18:1,color:txt,boxShadow:picked?"0 0 6px rgba(0,230,118,.6)":"none" }}>
              <span style={{ fontSize:11,lineHeight:1.1,opacity:0.7 }}>{e.n}</span>
              <span style={{ fontSize:12,fontWeight:800 }}>{e.s}</span>
            </button>;
          })}
        </div>
      </div>

      {sel && (
        <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,.85)",zIndex:100,display:"flex",alignItems:"center",justifyContent:"center",padding:20 }} onClick={function(){setSel(null)}}>
          <div onClick={function(e){e.stopPropagation()}} style={{ background:T.isLight?"#fff":"#0d1117",border:"2px solid "+(CC[sel.cat]||"#444"),borderRadius:16,padding:20,maxWidth:340,width:"100%",maxHeight:"80vh",overflowY:"auto" }}>
            <div style={{ display:"flex",justifyContent:"space-between",marginBottom:12 }}>
              <div>
                <span style={{ fontSize:14,color:T.textDim }}>#{sel.n}</span>
                <h2 style={{ fontSize:26,fontWeight:900,margin:"2px 0",color:CC[sel.cat] }}>{sel.s}</h2>
                <h3 style={{ fontSize:16,fontWeight:600,margin:0,color:T.text }}>{sel.name}</h3>
                <div style={{ fontSize:11,padding:"2px 7px",borderRadius:4,display:"inline-block",marginTop:4,background:(CC[sel.cat]||"#666")+"22",color:CC[sel.cat],border:"1px solid "+(CC[sel.cat]||"#666")+"44" }}>{sel.cat}</div>
              </div>
              <button onClick={function(){setSel(null)}} style={{ background:T.surfaceAlt,border:"none",borderRadius:8,width:28,height:28,color:T.textDim,fontSize:17,cursor:"pointer" }}>X</button>
            </div>
            <BohrAtomView element={sel} T={T} />
            <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:5,marginBottom:10 }}>
              {[["Mass",sel.m+" u"],["MP",sel.mp!=null&&sel.mp!==-1?sel.mp+"°C":"?"],["BP",sel.bp!=null&&sel.bp!==-1?sel.bp+"°C":"?"],["Density",sel.d+" g/cm³"],["Electroneg.",sel.en!=null?sel.en:"?"],["At. Radius",sel.ar!=null?sel.ar+" pm":"?"],["Ionization E.",sel.ie!=null?sel.ie+" kJ/mol":"?"],["Disc.",sel.disc===-1?"Ancient":String(sel.disc)],["Config",sel.config]].map(function(pair,i) {
                return <div key={i} style={{ background:T.surfaceAlt,borderRadius:5,padding:"5px 7px" }}>
                  <div style={{ fontSize:11,color:T.textDim,fontWeight:700 }}>{pair[0]}</div>
                  <div style={{ fontSize:13,color:T.text,fontWeight:600 }}>{pair[1]}</div>
                </div>;
              })}
            </div>
            <div style={{ background: T.isLight ? "rgba(245,158,11,.1)" : "rgba(255,215,0,.06)", border:"1px solid " + (T.isLight ? "rgba(217,119,6,.3)" : "rgba(255,215,0,.18)"), borderRadius:7, padding:8 }}>
              <div style={{ fontSize:11, color: T.isLight ? "#92400e" : "#ffd700", fontWeight:700, marginBottom:2 }}>FUN FACT</div>
              <p style={{ fontSize:13,color:T.text,lineHeight:1.5,margin:0 }}>{sel.fact}</p>
            </div>
            {getMnemonicForElement(sel.n) && (function() {
              var m = getMnemonicForElement(sel.n);
              return (
                <div style={{ marginTop:8,background:"linear-gradient(135deg,rgba(255,64,129,.12),rgba(255,145,0,.08))",border:"1.5px solid rgba(255,64,129,.35)",borderRadius:8,padding:9 }}>
                  <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:4 }}>
                    <div style={{ fontSize:11,color:"#ff4081",fontWeight:900,letterSpacing:0.8,display:"flex",alignItems:"center",gap:4 }}>
                      <span>🧠</span>
                      <span>MEMORY MNEMONIC (Chemistry Shortcut)</span>
                      <span style={{ fontSize:11,background:"rgba(255,64,129,.25)",color:"#ff4081",padding:"1px 4px",borderRadius:3,fontWeight:900 }}>VIRAL</span>
                    </div>
                    <div style={{ display:"flex",gap:4 }}>
                      <button onClick={function(){speakMnemonic(m.hindi);playBeep("tick");}} title="Listen" style={{ background:"rgba(255,255,255,.08)",border:"1px solid "+T.borderSoft,borderRadius:5,padding:"2px 6px",fontSize:11,cursor:"pointer",color:T.text }}>
                        🔊
                      </button>
                      <button onClick={function(){shareElementTrick(sel, m);}} title="Share to WhatsApp" style={{ background:"rgba(0,230,118,.15)",border:"1px solid rgba(0,230,118,.4)",borderRadius:5,padding:"2px 8px",fontSize:11,fontWeight:800,color:"#00e676",cursor:"pointer",fontFamily:"inherit" }}>
                        📤 Share
                      </button>
                    </div>
                  </div>
                  <div style={{ fontSize:11,color:T.textDim,marginBottom:3 }}>{m.groupTitle}</div>
                  <div style={{ fontSize:13,fontWeight:800,color: T.isLight ? "#92400e" : "#ffd700",marginBottom:6,letterSpacing:0.2 }}>
                    "{m.hindi}"
                  </div>
                  <div style={{ fontSize:11,color:T.text,background:T.surfaceAlt,padding:"5px 8px",borderRadius:6,border:"1px solid "+T.borderSoft,marginBottom:6 }}>
                    📍 <strong style={{ color:"#00e676" }}>"{m.elementWord}"</strong> = <strong style={{ color:"#40c4ff" }}>#{sel.n} {sel.s} ({sel.name})</strong>
                  </div>
                  <button onClick={function(){setShowMnemonics(true);setSel(null);playBeep("tick");}} style={{ width:"100%",padding:"6px 0",background:"rgba(255,64,129,.1)",border:"1px solid rgba(255,64,129,.25)",borderRadius:6,color:"#ff4081",fontSize:11,fontWeight:800,cursor:"pointer",textAlign:"center",fontFamily:"inherit" }}>
                    🔍 View All Periodic Table Tricks & Quiz ➔
                  </button>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {showCompare && compare.length === 2 && (
        <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,.88)",zIndex:100,display:"flex",alignItems:"center",justifyContent:"center",padding:20 }} onClick={function(){setShowCompare(false)}}>
          <div onClick={function(e){e.stopPropagation()}} style={{ background:T.isLight?"#fff":"#0d1117",border:"2px solid #00e676",borderRadius:16,padding:18,maxWidth:380,width:"100%",maxHeight:"85vh",overflowY:"auto" }}>
            <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8 }}>
              <div style={{ fontSize:13,fontWeight:800,color:"#00e676",letterSpacing:1 }}>⚖ COMPARE</div>
              <button onClick={function(){setShowCompare(false)}} style={{ background:T.surfaceAlt,border:"none",borderRadius:8,width:28,height:28,color:T.textDim,fontSize:17,cursor:"pointer" }}>X</button>
            </div>
            <CompareView elements={compare} T={T}/>
            <div style={{ fontSize:11,color:T.textDim,marginTop:8,textAlign:"center",fontStyle:"italic" }}>Green highlights the larger value</div>
          </div>
        </div>
      )}

      {showTrends && (
        <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,.88)",zIndex:100,display:"flex",alignItems:"center",justifyContent:"center",padding:14 }} onClick={function(){setShowTrends(false)}}>
          <div onClick={function(e){e.stopPropagation()}} style={{ background:T.isLight?"#fff":"#0d1117",border:"2px solid #40c4ff",borderRadius:16,padding:14,maxWidth:400,width:"100%",maxHeight:"90vh",overflowY:"auto" }}>
            <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8 }}>
              <div style={{ fontSize:13,fontWeight:800,color:"#40c4ff",letterSpacing:1 }}>📈 PERIODIC TRENDS</div>
              <button onClick={function(){setShowTrends(false)}} style={{ background:T.surfaceAlt,border:"none",borderRadius:8,width:28,height:28,color:T.textDim,fontSize:17,cursor:"pointer" }}>X</button>
            </div>
            <div style={{ display:"flex",gap:3,flexWrap:"wrap",marginBottom:8 }}>
              {Object.keys(COLOR_PROPS).filter(function(k){return k!=="category"}).map(function(k) {
                var on = trendProp === k;
                return <button key={k} onClick={function(){setTrendProp(k)}} style={{ padding:"4px 7px",borderRadius:5,fontSize:11,fontWeight:700,fontFamily:"inherit",cursor:"pointer",background:on?"rgba(64,196,255,.15)":T.surfaceAlt,border:"1px solid "+(on?"rgba(64,196,255,.4)":T.headerBorder),color:on?"#40c4ff":T.textDim }}>{COLOR_PROPS[k].label}</button>;
              })}
            </div>
            <div style={{ background:T.surfaceAlt,borderRadius:8,padding:6,border:"1px solid "+T.headerBorder }}>
              <TrendsGraph prop={trendProp} T={T}/>
            </div>
            <div style={{ fontSize:11,color:T.textDim,marginTop:8,lineHeight:1.5 }}>
              <strong style={{ color:T.text }}>Periodic Law:</strong> Notice how physical & chemical properties fluctuate periodically across rows and down columns!
            </div>
          </div>
        </div>
      )}

      {showFlashcards && (
        <ElementFlashcardsModal onClose={function(){setShowFlashcards(false)}} T={T}/>
      )}

      {showMnemonics && (
        <DesiMnemonicsModal
          onClose={function(){setShowMnemonics(false);}}
          onSelectElement={function(el){setSel(el);setShowMnemonics(false);}}
          T={T}
        />
      )}


    </div>
  );
}

/* ═══ MOLAR MASS CALCULATOR COMPONENT ═══ */
function parseChemicalFormula(formula) {
  formula = (formula || "").trim().replace(/\s+/g, "");
  if (!formula) return null;
  var parts = formula.split(/[\.·\*]/);
  var counts = {};

  function parsePart(str, multiplier) {
    multiplier = multiplier || 1;
    var stack = [{}];
    var i = 0;
    while (i < str.length) {
      var ch = str[i];
      if (ch === '(' || ch === '[') {
        stack.push({});
        i++;
      } else if (ch === ')' || ch === ']') {
        i++;
        var numStr = "";
        while (i < str.length && /\d/.test(str[i])) {
          numStr += str[i];
          i++;
        }
        var groupMult = numStr ? parseInt(numStr, 10) : 1;
        var top = stack.pop();
        var current = stack[stack.length - 1];
        if (top) {
          for (var el in top) {
            current[el] = (current[el] || 0) + top[el] * groupMult;
          }
        }
      } else if (/[A-Z]/.test(ch)) {
        var elName = ch;
        i++;
        if (i < str.length && /[a-z]/.test(str[i])) {
          elName += str[i];
          i++;
        }
        var countStr = "";
        while (i < str.length && /\d/.test(str[i])) {
          countStr += str[i];
          i++;
        }
        var elCount = countStr ? parseInt(countStr, 10) : 1;
        var cur = stack[stack.length - 1];
        cur[elName] = (cur[elName] || 0) + elCount;
      } else {
        i++;
      }
    }
    var res = stack[0];
    for (var k in res) {
      counts[k] = (counts[k] || 0) + res[k] * multiplier;
    }
  }

  var m0 = parts[0].match(/^(\d+)(.*)/);
  if (m0) {
    parsePart(m0[2], parseInt(m0[1], 10));
  } else {
    parsePart(parts[0], 1);
  }

  for (var p = 1; p < parts.length; p++) {
    var mp = parts[p].match(/^(\d+)?(.*)/);
    if (mp) {
      var mult = mp[1] ? parseInt(mp[1], 10) : 1;
      parsePart(mp[2] || "H2O", mult);
    }
  }

  var massMap = {};
  EL.forEach(function(e) { massMap[e.s] = e; });

  var totalMass = 0;
  var breakdown = [];
  for (var symb in counts) {
    var elInfo = massMap[symb];
    if (!elInfo) return { error: "Unknown element: " + symb };
    var elemTotalMass = counts[symb] * elInfo.m;
    totalMass += elemTotalMass;
    breakdown.push({
      symbol: symb,
      name: elInfo.name,
      cat: elInfo.cat,
      count: counts[symb],
      singleMass: elInfo.m,
      totalElemMass: elemTotalMass
    });
  }

  if (totalMass === 0) return null;

  breakdown.forEach(function(b) {
    b.percent = (b.totalElemMass / totalMass) * 100;
  });

  breakdown.sort(function(a, b) { return b.totalElemMass - a.totalElemMass; });

  return {
    formula: formula,
    totalMass: totalMass,
    breakdown: breakdown
  };
}

function MolarMassCalc(props) {
  var T = props.T;
  var [formula, setFormula] = useState("H2SO4");
  var presets = ["H2O","NaCl","H2SO4","Ca(OH)2","CaCO3","C6H12O6","KMnO4","(NH4)2SO4","CuSO4*5H2O","NaHCO3"];

  var result = useMemo(function() {
    return parseChemicalFormula(formula);
  }, [formula]);

  return (
    <div style={{ padding:14,maxWidth:420,margin:"0 auto" }}>
      <div style={{ textAlign:"center",marginBottom:12 }}>
        <h2 style={{ fontSize:18,fontWeight:900,color:"#00e676",letterSpacing:1 }}>⚖️ MOLAR MASS CALCULATOR</h2>
        <p style={{ fontSize:11,color:T.textDim,marginTop:2 }}>Enter any chemical formula or hydrate to calculate molecular weight and mass percent.</p>
      </div>

      <div style={{ display:"flex",gap:6,marginBottom:10 }}>
        <input
          value={formula}
          onChange={function(e){setFormula(e.target.value)}}
          placeholder="e.g. H2SO4, Ca(OH)2..."
          style={{ flex:1,padding:"10px 14px",fontSize:16,fontWeight:700,borderRadius:8,border:"1px solid "+T.headerBorder,background:T.surfaceAlt,color:T.text,fontFamily:"inherit",outline:"none" }}
        />
        {formula && <button onClick={function(){setFormula("")}} style={{ padding:"8px 12px",borderRadius:8,border:"1px solid "+T.headerBorder,background:T.surfaceAlt,color:T.textDim,fontSize:14,cursor:"pointer" }}>Clear</button>}
      </div>

      <div style={{ display:"flex",gap:4,flexWrap:"wrap",marginBottom:14 }}>
        {presets.map(function(p) {
          return <button key={p} onClick={function(){setFormula(p);playBeep("tick");}} style={{ padding:"4px 8px",borderRadius:6,fontSize:11,fontWeight:700,fontFamily:"inherit",background:formula===p?"rgba(0,230,118,.15)":T.surfaceAlt,border:"1px solid "+(formula===p?"#00e676":T.borderSoft),color:formula===p?"#00e676":T.textDim,cursor:"pointer" }}>{p}</button>;
        })}
      </div>

      {result && result.error && (
        <div style={{ padding:10,borderRadius:8,background:"rgba(255,80,80,.1)",border:"1px solid rgba(255,80,80,.3)",color:"#ef5350",fontSize:13,textAlign:"center" }}>
          {result.error}
        </div>
      )}

      {result && !result.error && (
        <div style={{ background:T.surfaceAlt,borderRadius:12,border:"1px solid "+T.headerBorder,padding:14 }}>
          <div style={{ textAlign:"center",paddingBottom:12,borderBottom:"1px solid "+T.borderSoft }}>
            <div style={{ fontSize:12,color:T.textDim,letterSpacing:1 }}>TOTAL MOLAR MASS</div>
            <div style={{ fontSize:32,fontWeight:900,color:"#00e676",margin:"4px 0" }}>{result.totalMass.toFixed(3)} <span style={{ fontSize:16,color:T.textDim }}>g/mol</span></div>
            <div style={{ fontSize:13,color:T.text,fontWeight:600 }}>{result.formula}</div>
          </div>

          {/* Mass Percentage Stacked Bar */}
          <div style={{ margin:"14px 0 8px" }}>
            <div style={{ fontSize:11,color:T.textDim,fontWeight:700,marginBottom:4 }}>MASS PERCENTAGE COMPOSITION</div>
            <div style={{ display:"flex",height:14,borderRadius:7,overflow:"hidden",boxShadow:"inset 0 1px 3px rgba(0,0,0,.3)" }}>
              {result.breakdown.map(function(item) {
                var c = CC[item.cat] || "#29b6f6";
                return <div key={item.symbol} title={item.symbol+": "+item.percent.toFixed(1)+"%"} style={{ width:item.percent+"%",background:c,minWidth:item.percent>0?4:0 }} />;
              })}
            </div>
          </div>

          <div style={{ marginTop:10 }}>
            {result.breakdown.map(function(item) {
              var c = CC[item.cat] || "#29b6f6";
              return (
                <div key={item.symbol} style={{ display:"flex",alignItems:"center",justifyContent:"space-between",padding:"6px 0",borderBottom:"1px solid "+T.borderSoft }}>
                  <div style={{ display:"flex",alignItems:"center",gap:8 }}>
                    <div style={{ width:24,height:24,borderRadius:4,background:c+"22",color:c,border:"1px solid "+c+"55",display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:900 }}>{item.symbol}</div>
                    <div>
                      <div style={{ fontSize:12,fontWeight:700,color:T.text }}>{item.name} <span style={{ fontSize:11,color:T.textDim }}>×{item.count}</span></div>
                      <div style={{ fontSize:11,color:T.textDim }}>{item.singleMass.toFixed(3)} u</div>
                    </div>
                  </div>
                  <div style={{ textAlign:"right" }}>
                    <div style={{ fontSize:13,fontWeight:800,color:c }}>{item.percent.toFixed(2)}%</div>
                    <div style={{ fontSize:11,color:T.textDim }}>{item.totalElemMass.toFixed(2)} g/mol</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══ EQUATION BALANCER ═══ */
function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = b; b = a % b; a = t; } return a; }
function lcm(a, b) { if (!a || !b) return 0; return Math.abs(a * b) / (gcd(a, b) || 1); }

function Frac(n, d) {
  d = d || 1;
  if (d < 0) { n = -n; d = -d; }
  var g = gcd(n, d) || 1;
  this.n = Math.round(n / g);
  this.d = Math.round(d / g);
}
Frac.prototype.add = function(f) { return new Frac(this.n * f.d + f.n * this.d, this.d * f.d); };
Frac.prototype.sub = function(f) { return new Frac(this.n * f.d - f.n * this.d, this.d * f.d); };
Frac.prototype.mul = function(f) { return new Frac(this.n * f.n, this.d * f.d); };
Frac.prototype.div = function(f) { return new Frac(this.n * f.d, this.d * f.n); };
Frac.prototype.isZero = function() { return this.n === 0; };

function parseCompoundMap(str) {
  var stack = [{}];
  var i = 0;
  while (i < str.length) {
    var ch = str[i];
    if (ch === '(' || ch === '[') { stack.push({}); i++; }
    else if (ch === ')' || ch === ']') {
      i++;
      var n = '';
      while (i < str.length && /\d/.test(str[i])) { n += str[i]; i++; }
      var mult = n ? parseInt(n, 10) : 1;
      var top = stack.pop();
      var cur = stack[stack.length - 1];
      if (top) { for (var k in top) cur[k] = (cur[k] || 0) + top[k] * mult; }
    } else if (/[A-Z]/.test(ch)) {
      var el = ch; i++;
      if (i < str.length && /[a-z]/.test(str[i])) { el += str[i]; i++; }
      var n2 = '';
      while (i < str.length && /\d/.test(str[i])) { n2 += str[i]; i++; }
      var count = n2 ? parseInt(n2, 10) : 1;
      var cur2 = stack[stack.length - 1];
      cur2[el] = (cur2[el] || 0) + count;
    } else { i++; }
  }
  return stack[0];
}

function balanceChemicalEquation(eqStr) {
  if (!eqStr) return null;
  var parts = eqStr.split(/->|=|→/);
  if (parts.length !== 2) return { error: "Include '->' or '=' between reactants and products" };
  var left = parts[0].split('+').map(function(s){return s.trim()}).filter(Boolean);
  var right = parts[1].split('+').map(function(s){return s.trim()}).filter(Boolean);
  if (!left.length || !right.length) return { error: "Enter both reactants and products" };

  var allCompounds = left.concat(right);
  var nComp = allCompounds.length;
  var parsed = allCompounds.map(parseCompoundMap);

  var elements = [];
  for (var i = 0; i < parsed.length; i++) {
    for (var el in parsed[i]) {
      if (elements.indexOf(el) === -1) elements.push(el);
    }
  }

  var M = [];
  for (var e = 0; e < elements.length; e++) {
    var elem = elements[e];
    var row = [];
    for (var j = 0; j < nComp; j++) {
      var count = parsed[j][elem] || 0;
      var sign = j < left.length ? 1 : -1;
      row.push(new Frac(sign * count, 1));
    }
    M.push(row);
  }

  var nRows = M.length;
  var nCols = nComp;
  var lead = 0;
  for (var r = 0; r < nRows; r++) {
    if (lead >= nCols) break;
    var iRow = r;
    while (M[iRow][lead].isZero()) {
      iRow++;
      if (iRow === nRows) {
        iRow = r;
        lead++;
        if (lead === nCols) break;
      }
    }
    if (lead === nCols) break;
    var temp = M[iRow]; M[iRow] = M[r]; M[r] = temp;
    var lv = M[r][lead];
    for (var j2 = 0; j2 < nCols; j2++) M[r][j2] = M[r][j2].div(lv);
    for (var i2 = 0; i2 < nRows; i2++) {
      if (i2 !== r) {
        var factor = M[i2][lead];
        if (!factor.isZero()) {
          for (var j3 = 0; j3 < nCols; j3++) {
            M[i2][j3] = M[i2][j3].sub(factor.mul(M[r][j3]));
          }
        }
      }
    }
    lead++;
  }

  var solution = new Array(nCols);
  for (var si = 0; si < nCols; si++) solution[si] = null;
  solution[nCols - 1] = new Frac(1, 1);
  for (var r2 = nRows - 1; r2 >= 0; r2--) {
    var leadCol = -1;
    for (var c = 0; c < nCols - 1; c++) {
      if (!M[r2][c].isZero()) { leadCol = c; break; }
    }
    if (leadCol !== -1) {
      var val = new Frac(0, 1);
      for (var c2 = leadCol + 1; c2 < nCols; c2++) {
        val = val.sub(M[r2][c2].mul(solution[c2]));
      }
      solution[leadCol] = val;
    }
  }

  for (var sIdx = 0; sIdx < nCols; sIdx++) {
    if (!solution[sIdx]) solution[sIdx] = new Frac(1, 1);
  }

  var allPos = solution.every(function(f){return f.n > 0});
  if (!allPos) {
    var allNeg = solution.every(function(f){return f.n < 0});
    if (allNeg) solution = solution.map(function(f){return new Frac(-f.n, f.d)});
    else return { error: "Could not find integer stoichiometric balance" };
  }

  var overallLCM = 1;
  for (var li = 0; li < solution.length; li++) overallLCM = lcm(overallLCM, solution[li].d);
  var intCoeffs = solution.map(function(f){return f.n * (overallLCM / f.d)});

  var commonGCD = intCoeffs[0];
  for (var ci = 0; ci < intCoeffs.length; ci++) commonGCD = gcd(commonGCD, intCoeffs[ci]);
  intCoeffs = intCoeffs.map(function(c){return c / commonGCD});

  var leftStr = left.map(function(c, i){ return (intCoeffs[i] > 1 ? intCoeffs[i] : '') + c; }).join(' + ');
  var rightStr = right.map(function(c, i){
    var coeff = intCoeffs[left.length + i];
    return (coeff > 1 ? coeff : '') + c;
  }).join(' + ');

  var tally = elements.map(function(el) {
    var lCount = 0, rCount = 0;
    for (var i = 0; i < left.length; i++) lCount += (parsed[i][el] || 0) * intCoeffs[i];
    for (var j = 0; j < right.length; j++) rCount += (parsed[left.length + j][el] || 0) * intCoeffs[left.length + j];
    return { element: el, left: lCount, right: rCount };
  });

  return {
    balanced: leftStr + " -> " + rightStr,
    coeffs: intCoeffs,
    tally: tally
  };
}

function EquationBalancerView(props) {
  var T = props.T;
  var [rawEq, setRawEq] = useState("Fe + O2 -> Fe2O3");
  var presets = [
    "Fe + O2 -> Fe2O3",
    "C3H8 + O2 -> CO2 + H2O",
    "KMnO4 + HCl -> KCl + MnCl2 + Cl2 + H2O",
    "Al + CuSO4 -> Al2(SO4)3 + Cu",
    "H2 + O2 -> H2O",
    "NaOH + H2SO4 -> Na2SO4 + H2O",
    "Ca(OH)2 + CO2 -> CaCO3 + H2O"
  ];

  var result = useMemo(function() {
    return balanceChemicalEquation(rawEq);
  }, [rawEq]);

  return (
    <div style={{ padding:14,maxWidth:420,margin:"0 auto" }}>
      <div style={{ textAlign:"center",marginBottom:12 }}>
        <h2 style={{ fontSize:18,fontWeight:900,color:"#40c4ff",letterSpacing:1 }}>🔄 CHEMICAL EQUATION BALANCER</h2>
        <p style={{ fontSize:11,color:T.textDim,marginTop:2 }}>Enter any reaction to balance atoms and stoichiometric coefficients.</p>
      </div>

      <div style={{ display:"flex",gap:6,marginBottom:10 }}>
        <input
          value={rawEq}
          onChange={function(e){setRawEq(e.target.value)}}
          placeholder="e.g. Fe + O2 -> Fe2O3"
          style={{ flex:1,padding:"10px 14px",fontSize:14,fontWeight:700,borderRadius:8,border:"1px solid "+T.headerBorder,background:T.surfaceAlt,color:T.text,fontFamily:"inherit",outline:"none" }}
        />
        {rawEq && <button onClick={function(){setRawEq("")}} style={{ padding:"8px 12px",borderRadius:8,border:"1px solid "+T.headerBorder,background:T.surfaceAlt,color:T.textDim,fontSize:14,cursor:"pointer" }}>Clear</button>}
      </div>

      <div style={{ display:"flex",gap:4,flexWrap:"wrap",marginBottom:14 }}>
        {presets.map(function(p) {
          return <button key={p} onClick={function(){setRawEq(p);playBeep("tick");}} style={{ padding:"4px 8px",borderRadius:6,fontSize:11,fontWeight:700,fontFamily:"inherit",background:rawEq===p?"rgba(64,196,255,.15)":T.surfaceAlt,border:"1px solid "+(rawEq===p?"#40c4ff":T.borderSoft),color:rawEq===p?"#40c4ff":T.textDim,cursor:"pointer" }}>{p}</button>;
        })}
      </div>

      {result && result.error && (
        <div style={{ padding:10,borderRadius:8,background:"rgba(255,80,80,.1)",border:"1px solid rgba(255,80,80,.3)",color:"#ef5350",fontSize:13,textAlign:"center" }}>
          {result.error}
        </div>
      )}

      {result && !result.error && (
        <div style={{ background:T.surfaceAlt,borderRadius:12,border:"1px solid "+T.headerBorder,padding:14 }}>
          <div style={{ textAlign:"center",paddingBottom:12,borderBottom:"1px solid "+T.borderSoft }}>
            <div style={{ fontSize:11,color:"#00e676",fontWeight:800,letterSpacing:1 }}>✓ BALANCED EQUATION</div>
            <div style={{ fontSize:16,fontWeight:900,color:T.text,margin:"8px 0",lineHeight:1.4 }}>{result.balanced}</div>
          </div>

          <div style={{ marginTop:12 }}>
            <div style={{ fontSize:11,color:T.textDim,fontWeight:700,marginBottom:6 }}>ATOM AUDIT TALLY</div>
            <div style={{ display:"grid",gridTemplateColumns:"repeat(3, 1fr)",gap:6 }}>
              {result.tally.map(function(t) {
                return (
                  <div key={t.element} style={{ background:"rgba(0,230,118,.05)",border:"1px solid rgba(0,230,118,.15)",borderRadius:6,padding:"6px 8px",textAlign:"center" }}>
                    <div style={{ fontSize:12,fontWeight:900,color:"#00e676" }}>{t.element}</div>
                    <div style={{ fontSize:11,color:T.text,marginTop:2 }}>{t.left} = {t.right}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══ FLAME TEST & EMISSION SPECTROSCOPY LAB ═══ */
const FLAME_SALTS = [
  {
    id: "na",
    metal: "Sodium",
    cation: "Na⁺",
    salt: "NaCl",
    saltName: "Sodium Chloride",
    colorName: "Intense Golden Yellow",
    flameOuter: "#ffea00",
    flameInner: "#ffd600",
    flameCore: "#fff9c4",
    halo: "rgba(255,234,0,0.45)",
    wavelength: 589,
    freq: "5.09 × 10¹⁴ Hz",
    energy: "2.11 eV (203 kJ/mol)",
    transition: "3p → 3s orbital relaxation",
    fact: "Sodium D-lines (589 nm) are so intense they overwhelm almost all other colors. Used in yellow streetlights and fireworks.",
    firework: "Yellow celebratory fireworks & road flares"
  },
  {
    id: "k",
    metal: "Potassium",
    cation: "K⁺",
    salt: "KCl",
    saltName: "Potassium Chloride",
    colorName: "Lilac / Pale Violet",
    flameOuter: "#ba68c8",
    flameInner: "#ce93d8",
    flameCore: "#f3e5f5",
    halo: "rgba(186,104,200,0.45)",
    wavelength: 404,
    freq: "7.42 × 10¹⁴ Hz",
    energy: "3.06 eV (296 kJ/mol)",
    transition: "5p → 4s & 4p → 4s orbital transitions",
    fact: "Easily masked by sodium contamination; chemists view through blue cobalt glass to filter yellow light. Essential for plant fertilizers.",
    firework: "Violet pyrotechnic stars (often mixed with copper blue)"
  },
  {
    id: "cu",
    metal: "Copper(II)",
    cation: "Cu²⁺",
    salt: "CuCl₂",
    saltName: "Copper(II) Chloride",
    colorName: "Emerald Green & Azure",
    flameOuter: "#00e676",
    flameInner: "#00e5ff",
    flameCore: "#e0f7fa",
    halo: "rgba(0,230,118,0.45)",
    wavelength: 510,
    freq: "5.88 × 10¹⁴ Hz",
    energy: "2.43 eV (234 kJ/mol)",
    transition: "d-orbital ligand-field & atomic emission",
    fact: "Copper halides produce the most prized turquoise and emerald hues in pyrotechnics and color campfire pinecones.",
    firework: "Blue and emerald fireworks (most complex to balance)"
  },
  {
    id: "li",
    metal: "Lithium",
    cation: "Li⁺",
    salt: "LiCl",
    saltName: "Lithium Chloride",
    colorName: "Carmine / Crimson Red",
    flameOuter: "#ff1744",
    flameInner: "#ff5252",
    flameCore: "#ffebee",
    halo: "rgba(255,23,68,0.45)",
    wavelength: 671,
    freq: "4.47 × 10¹⁴ Hz",
    energy: "1.85 eV (178 kJ/mol)",
    transition: "2p → 2s orbital relaxation",
    fact: "Lithium gives a distinct vivid magenta-crimson flame, deeper red than strontium; used in emergency aviation signal flares.",
    firework: "Red pyrotechnic flares & aerospace tracer rounds"
  },
  {
    id: "ca",
    metal: "Calcium",
    cation: "Ca²⁺",
    salt: "CaCl₂",
    saltName: "Calcium Chloride",
    colorName: "Brick Red / Warm Orange",
    flameOuter: "#ff6d00",
    flameInner: "#ff9100",
    flameCore: "#fff3e0",
    halo: "rgba(255,109,0,0.45)",
    wavelength: 622,
    freq: "4.82 × 10¹⁴ Hz",
    energy: "1.99 eV (192 kJ/mol)",
    transition: "Molecular CaOH and CaCl band emissions",
    fact: "Calcium salts produce a warm brick-orange flame glow. Used in road safety flares and orange display fireworks.",
    firework: "Orange fireworks & highway emergency flares"
  },
  {
    id: "sr",
    metal: "Strontium",
    cation: "Sr²⁺",
    salt: "Sr(NO₃)₂",
    saltName: "Strontium Nitrate",
    colorName: "Intense Scarlet Red",
    flameOuter: "#d50000",
    flameInner: "#ff1744",
    flameCore: "#ff8a80",
    halo: "rgba(213,0,0,0.5)",
    wavelength: 650,
    freq: "4.61 × 10¹⁴ Hz",
    energy: "1.91 eV (184 kJ/mol)",
    transition: "Molecular SrOH & atomic Sr transitions",
    fact: "The primary chemical used worldwide for bright pure red in festive celebration fireworks and military signal torches.",
    firework: "Standard deep red celebration fireworks"
  },
  {
    id: "ba",
    metal: "Barium",
    cation: "Ba²⁺",
    salt: "BaCl₂",
    saltName: "Barium Chloride",
    colorName: "Apple Green / Lime",
    flameOuter: "#64dd17",
    flameInner: "#76ff03",
    flameCore: "#f1f8e9",
    halo: "rgba(118,255,3,0.45)",
    wavelength: 524,
    freq: "5.72 × 10¹⁴ Hz",
    energy: "2.37 eV (228 kJ/mol)",
    transition: "Molecular BaCl & BaOH band emissions",
    fact: "Barium chloride generates the radiant bright green stars in fireworks displays. Also used in medical gastrointestinal X-rays.",
    firework: "Brilliant green celebratory fireworks"
  },
  {
    id: "cs",
    metal: "Cesium",
    cation: "Cs⁺",
    salt: "CsCl",
    saltName: "Cesium Chloride",
    colorName: "Sky Blue / Pale Violet",
    flameOuter: "#2979ff",
    flameInner: "#82b1ff",
    flameCore: "#e3f2fd",
    halo: "rgba(41,121,255,0.45)",
    wavelength: 455,
    freq: "6.59 × 10¹⁴ Hz",
    energy: "2.72 eV (263 kJ/mol)",
    transition: "6p → 6s doublet emission",
    fact: "Discovered in 1860 by Bunsen & Kirchhoff using flame spectroscopy! Named from Latin 'caesius' meaning sky blue. Powers atomic clocks.",
    firework: "Specialty blue rocket fuels & atomic clocks"
  },
  {
    id: "b",
    metal: "Boron",
    cation: "B³⁺",
    salt: "H₃BO₃",
    saltName: "Boric Acid",
    colorName: "Bright Neon Green",
    flameOuter: "#00c853",
    flameInner: "#69f0ae",
    flameCore: "#e8f5e9",
    halo: "rgba(0,200,83,0.45)",
    wavelength: 546,
    freq: "5.49 × 10¹⁴ Hz",
    energy: "2.27 eV (219 kJ/mol)",
    transition: "BO₂ molecular transition system",
    fact: "Trimethyl borate burns with an unmistakably pure electric green flame; used in specialty stage pyrotechnics and igniters.",
    firework: "Vibrant neon-green theatrical effects & igniters"
  },
  {
    id: "fe",
    metal: "Iron",
    cation: "Fe³⁺",
    salt: "FeCl₃",
    saltName: "Iron(III) Chloride",
    colorName: "Golden Sparks & Amber",
    flameOuter: "#ff8f00",
    flameInner: "#ffa000",
    flameCore: "#fff8e1",
    halo: "rgba(255,143,0,0.45)",
    wavelength: 585,
    freq: "5.13 × 10¹⁴ Hz",
    energy: "2.12 eV (205 kJ/mol)",
    transition: "Atomic Fe emission & incandescent micro-combustion",
    fact: "Iron and carbon micro-particles produce the branching golden showers and sparkles seen in festive handheld sparklers (phuljhadis).",
    firework: "Diwali sparklers & golden fountain cascades"
  }
];

function generateMysteryOptions(target) {
  var decoys = FLAME_SALTS.filter(function(s) { return s.id !== target.id; });
  decoys.sort(function() { return 0.5 - Math.random(); });
  var opts = [target].concat(decoys.slice(0, 3));
  opts.sort(function() { return 0.5 - Math.random(); });
  return opts;
}

function FlameBurnerGraphic(props) {
  var salt = props.salt;
  var isBurning = props.isBurning;
  var airHoleOpen = props.airHoleOpen;
  var cobaltGlass = props.cobaltGlass;
  var onToggleBurn = props.onToggleBurn;
  var onToggleAirHole = props.onToggleAirHole;

  var isNaFiltered = cobaltGlass && salt && salt.id === "na";

  var flameOuterColor = !airHoleOpen ? "#ff9100" : (isBurning && salt ? salt.flameOuter : "#40c4ff");
  var flameInnerColor = !airHoleOpen ? "#ffd600" : (isBurning && salt ? salt.flameInner : "#00b0ff");
  var flameCoreColor  = !airHoleOpen ? "#fff3e0" : (isBurning && salt ? salt.flameCore  : "#ffffff");
  var flameHaloColor  = !airHoleOpen ? "rgba(255,145,0,0.3)" : (isBurning && salt ? salt.halo : "rgba(64,196,255,0.25)");

  if (isNaFiltered) {
    flameOuterColor = "rgba(120,80,200,0.18)";
    flameInnerColor = "rgba(100,60,180,0.12)";
    flameCoreColor  = "rgba(80,50,160,0.08)";
    flameHaloColor  = "transparent";
  }

  var loopX = isBurning ? 160 : 235;
  var loopY = isBurning ? 76 : 48;

  return (
    <div style={{ position:"relative",width:"100%",height:220,borderRadius:12,overflow:"hidden",background:"radial-gradient(ellipse at 50% 90%, #0d1629 0%, #060814 85%)",border:"1.5px solid #1e293b",boxShadow:"inset 0 2px 10px rgba(0,0,0,.6)" }}>
      <div style={{
        position:"absolute",left:"50%",top:"42%",transform:"translate(-50%,-50%)",
        width:isBurning?180:120,height:isBurning?180:120,borderRadius:"50%",
        background:"radial-gradient(circle,"+flameHaloColor+" 0%, transparent 70%)",
        pointerEvents:"none",transition: "transform 0.4s ease, opacity 0.4s ease, background-color 0.4s ease, border-color 0.4s ease"
      }} />

      <svg width="100%" height="100%" viewBox="0 0 320 220" preserveAspectRatio="xMidYMid meet" style={{ overflow:"visible" }}>
        <defs>
          <linearGradient id="flameGradOuter" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor={flameInnerColor} stopOpacity="0.95" />
            <stop offset="60%" stopColor={flameOuterColor} stopOpacity="0.85" />
            <stop offset="100%" stopColor={flameOuterColor} stopOpacity="0" />
          </linearGradient>
          <linearGradient id="flameGradInner" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor={flameCoreColor} stopOpacity="0.98" />
            <stop offset="70%" stopColor={flameInnerColor} stopOpacity="0.9" />
            <stop offset="100%" stopColor={flameOuterColor} stopOpacity="0.2" />
          </linearGradient>
          <linearGradient id="burnerMetal" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#455a64" />
            <stop offset="40%" stopColor="#90a4ae" />
            <stop offset="70%" stopColor="#78909c" />
            <stop offset="100%" stopColor="#37474f" />
          </linearGradient>
          <linearGradient id="burnerBaseGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#546e7a" />
            <stop offset="100%" stopColor="#263238" />
          </linearGradient>
        </defs>

        <line x1="0" y1="205" x2="320" y2="205" stroke="#1e293b" strokeWidth="2" />
        <rect x="0" y="206" width="320" height="14" fill="#0b0f19" />

        <path d="M 160 190 Q 230 200 320 195" fill="none" stroke="#263238" strokeWidth="6" strokeLinecap="round" />
        <path d="M 160 190 Q 230 200 320 195" fill="none" stroke="#37474f" strokeWidth="2" strokeDasharray="3,3" />

        <ellipse cx="160" cy="202" rx="46" ry="6" fill="#1e293b" opacity="0.6" />
        <path d="M 125 198 L 195 198 L 190 205 L 130 205 Z" fill="url(#burnerBaseGrad)" stroke="#1e293b" strokeWidth="1" />
        <rect x="135" y="190" width="50" height="9" rx="2" fill="url(#burnerMetal)" />

        <rect x="153" y="112" width="14" height="78" rx="1.5" fill="url(#burnerMetal)" stroke="#263238" strokeWidth="1" />
        <rect x="151" y="110" width="18" height="3.5" rx="1" fill="#b0bec5" />

        <g onClick={onToggleAirHole} style={{ cursor:"pointer" }}>
          <rect x="150" y="165" width="20" height="16" rx="2.5" fill="#37474f" stroke={airHoleOpen ? "#40c4ff" : "#ff9100"} strokeWidth="1.2" />
          <circle cx={airHoleOpen ? 160 : 155} cy="173" r="3.5" fill={airHoleOpen ? "#0d1629" : "#455a64"} stroke="#263238" strokeWidth="0.8" style={{ transition: "transform 0.2s ease, opacity 0.2s ease, background-color 0.2s ease, border-color 0.2s ease" }} />
          <text x="175" y="176" fontSize="10" fill={airHoleOpen ? "#40c4ff" : "#ff9100"} fontWeight="bold" fontFamily="inherit">{airHoleOpen ? "AIR OPEN" : "AIR CLOSED"}</text>
        </g>

        <g style={{ transformOrigin:"160px 112px", animation: isBurning ? "flameFlutter 0.3s ease-in-out infinite" : "flameFlutter 0.45s ease-in-out infinite" }}>
          <path
            d={isBurning
              ? "M 160 18 Q 140 50 147 112 Q 160 114 173 112 Q 180 50 160 18 Z"
              : "M 160 38 Q 146 65 150 112 Q 160 114 170 112 Q 174 65 160 38 Z"}
            fill="url(#flameGradOuter)"
          />
          <path
            d={isBurning
              ? "M 160 48 Q 148 76 153 112 Q 160 113.5 167 112 Q 172 76 160 48 Z"
              : "M 160 68 Q 152 86 154 112 Q 160 113 166 112 Q 168 86 160 68 Z"}
            fill="url(#flameGradInner)"
          />
          <ellipse cx="160" cy="104" rx="3.5" ry="6" fill={flameCoreColor} opacity="0.8" />
        </g>

        {isBurning && !isNaFiltered && (
          <g>
            {[
              { cx:155, cy:60, dur:0.8, d:-12 },
              { cx:164, cy:52, dur:0.95, d:8 },
              { cx:158, cy:40, dur:1.1, d:-6 },
              { cx:166, cy:34, dur:0.75, d:14 },
              { cx:152, cy:26, dur:0.85, d:-10 }
            ].map(function(sp, i) {
              return (
                <circle key={i} cx={sp.cx} cy={sp.cy} r={i%2===0?1.8:1.2} fill={flameCoreColor}>
                  <animate attributeName="cy" values={sp.cy+";"+(sp.cy-45)} dur={sp.dur+"s"} repeatCount="indefinite" />
                  <animate attributeName="cx" values={sp.cx+";"+(sp.cx+sp.d)} dur={sp.dur+"s"} repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0.9;1;0" dur={sp.dur+"s"} repeatCount="indefinite" />
                </circle>
              );
            })}
          </g>
        )}

        <g onClick={onToggleBurn} style={{ transition: "transform 0.35s cubic-bezier(.4,0,.2,1), opacity 0.35s cubic-bezier(.4,0,.2,1), background-color 0.35s cubic-bezier(.4,0,.2,1), border-color 0.35s cubic-bezier(.4,0,.2,1)", cursor:"pointer" }}>
          <line x1="290" y1="20" x2={loopX+4} y2={loopY} stroke="#90a4ae" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="290" y1="20" x2="315" y2="10" stroke="#ffb74d" strokeWidth="5" strokeLinecap="round" />
          <circle cx={loopX} cy={loopY} r="4.5" fill="none" stroke="#cfd8dc" strokeWidth="1.6" />
          {salt && (
            <circle cx={loopX} cy={loopY} r={isBurning ? 3.2 : 2.6} fill={isBurning ? flameCoreColor : salt.flameOuter} opacity={isBurning ? 0.95 : 0.75}>
              {isBurning && <animate attributeName="r" values="2.8;3.4;2.8" dur="0.3s" repeatCount="indefinite" />}
            </circle>
          )}
          <text x={isBurning ? 222 : 195} y="66" fontSize="10" fill="#94a3b8" fontFamily="inherit">{isBurning ? "TAP WIRE: REMOVE" : "TAP WIRE: DIP IN FLAME"}</text>
        </g>
      </svg>

      {cobaltGlass && (
        <div data-dark="1" style={{ position:"absolute",inset:0,background:"rgba(13,27,84,0.72)",pointerEvents:"none",display:"flex",flexDirection:"column",justifyContent:"space-between",padding:8,boxShadow:"inset 0 0 20px rgba(0,20,120,.8)" }}>
          <div style={{ display:"inline-flex",alignItems:"center",gap:6,background:"rgba(0,0,40,.7)",padding:"4px 8px",borderRadius:6,border:"1px solid #3d5afe",alignSelf:"flex-start" }}>
            <span style={{ fontSize:12 }}>👓</span>
            <span style={{ fontSize:11,fontWeight:800,color:"#82b1ff",letterSpacing:0.5 }}>COBALT BLUE GLASS ACTIVE</span>
          </div>
          {isNaFiltered && (
            <div style={{ background:"rgba(0,0,0,.75)",border:"1px solid #ffd600",borderRadius:6,padding:"4px 8px",alignSelf:"center",textAlign:"center" }}>
              <span style={{ fontSize:11,fontWeight:800,color:"#ffd600" }}>589nm Yellow Light Absorbed!</span>
              <div style={{ fontSize:11,color:"#b0bec5" }}>Cobalt ions absorb yellow, revealing underlying trace violet emissions.</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function FlameSpectrumBar(props) {
  var salt = props.salt;
  var isBurning = props.isBurning !== false;
  var T = props.T;
  if (!salt) return null;

  var pct = Math.max(2, Math.min(98, ((salt.wavelength - 380) / (750 - 380)) * 100));

  return (
    <div style={{ background:T.surfaceAlt,borderRadius:10,padding:"10px 12px",margin:"10px 0 0",border:"1px solid "+(isBurning ? salt.flameOuter+"66" : T.borderSoft),transition:"border-color 0.3s ease" }}>
      <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:4 }}>
        <div style={{ fontSize:11,fontWeight:800,letterSpacing:1,color:"#40c4ff" }}>
          EMISSION SPECTROSCOPY {isBurning ? "• LIVE PEAK" : "• STANDBY"}
        </div>
        <div style={{ fontSize:13,fontWeight:900,color:salt.flameOuter }}>λ = {salt.wavelength} nm</div>
      </div>

      <div style={{ position:"relative",height:18,borderRadius:9,background:"linear-gradient(90deg, #7c4dff 0%, #2979ff 18%, #00e5ff 31%, #00e676 43%, #ffd600 56%, #ff6d00 70%, #d50000 100%)",margin:"12px 0 8px",boxShadow:"inset 0 1px 3px rgba(0,0,0,.5)",opacity:isBurning?1:0.45,transition:"opacity 0.3s ease" }}>
        <div style={{
          position:"absolute",left:pct+"%",top:-5,bottom:-5,width:isBurning?5:3,borderRadius:2,
          background:"#ffffff",boxShadow:isBurning?("0 0 10px #ffffff, 0 0 18px "+salt.flameOuter):"none",
          transform:"translateX(-50%)",transition: "transform 0.35s cubic-bezier(.4,0,.2,1), opacity 0.35s cubic-bezier(.4,0,.2,1), background-color 0.35s cubic-bezier(.4,0,.2,1), border-color 0.35s cubic-bezier(.4,0,.2,1)",zIndex:2
        }} />
      </div>

      <div style={{ display:"flex",justifyContent:"space-between",fontSize:11,color:T.textDim,fontWeight:700,marginBottom:8 }}>
        <span>380 nm (UV / Violet)</span>
        <span>480 nm (Cyan)</span>
        <span>580 nm (Yellow)</span>
        <span>750 nm (Infrared / Red)</span>
      </div>

      <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:6 }}>
        <div style={{ background:"rgba(255,255,255,.02)",borderRadius:6,padding:"6px 8px",border:"1px solid "+T.borderSoft }}>
          <div style={{ fontSize:11,color:T.textDim,fontWeight:700 }}>PHOTON ENERGY (E = hc/λ)</div>
          <div style={{ fontSize:11,fontWeight:800,color:T.text,marginTop:1 }}>{salt.energy}</div>
        </div>
        <div style={{ background:"rgba(255,255,255,.02)",borderRadius:6,padding:"6px 8px",border:"1px solid "+T.borderSoft }}>
          <div style={{ fontSize:11,color:T.textDim,fontWeight:700 }}>FREQUENCY (ν = c/λ)</div>
          <div style={{ fontSize:11,fontWeight:800,color:T.text,marginTop:1 }}>{salt.freq}</div>
        </div>
      </div>

      <div style={{ marginTop:6,background:"rgba(64,196,255,.05)",border:"1px solid rgba(64,196,255,.15)",borderRadius:6,padding:"6px 8px" }}>
        <div style={{ fontSize:11,color:"#40c4ff",fontWeight:800 }}>ELECTRON TRANSITION</div>
        <p style={{ fontSize:11,color:T.text,margin:"2px 0 0",lineHeight:1.3 }}>{salt.transition}</p>
      </div>

      <div style={{ marginTop:6,background:"rgba(255,215,0,.05)",border:"1px solid rgba(255,215,0,.15)",borderRadius:6,padding:"6px 8px" }}>
        <div style={{ fontSize:11,color:"#ffd700",fontWeight:800 }}>🎆 PYROTECHNIC & PRACTICAL USE</div>
        <p style={{ fontSize:11,color:T.text,margin:"2px 0 0",lineHeight:1.3 }}>{salt.firework}</p>
        <p style={{ fontSize:11,color:T.textDim,margin:"3px 0 0",lineHeight:1.3,fontStyle:"italic" }}>{salt.fact}</p>
      </div>
    </div>
  );
}

function FlameTestView(props) {
  var T = props.T;
  var [mode, setMode] = useState("lab");
  var [saltId, setSaltId] = useState("na");
  var [isBurning, setIsBurning] = useState(true);
  var [cobaltGlass, setCobaltGlass] = useState(false);
  var [airHoleOpen, setAirHoleOpen] = useState(true);

  var [mysteryTarget, setMysteryTarget] = useState(function() {
    return FLAME_SALTS[Math.floor(Math.random() * FLAME_SALTS.length)];
  });
  var [mysteryOptions, setMysteryOptions] = useState(function() {
    return generateMysteryOptions(FLAME_SALTS[Math.floor(Math.random() * FLAME_SALTS.length)]);
  });
  var [mysteryAnswer, setMysteryAnswer] = useState(null);
  var [mysteryStreak, setMysteryStreak] = useState(0);
  var [mysteryScore, setMysteryScore] = useState(0);

  function resetMystery() {
    var nextTarget = FLAME_SALTS[Math.floor(Math.random() * FLAME_SALTS.length)];
    setMysteryTarget(nextTarget);
    setMysteryOptions(generateMysteryOptions(nextTarget));
    setMysteryAnswer(null);
    setIsBurning(true);
  }

  var currentSalt = mode === "mystery"
    ? mysteryTarget
    : FLAME_SALTS.find(function(s) { return s.id === saltId; }) || FLAME_SALTS[0];

  return (
    <div style={{ padding:"10px 12px 24px" }}>
      <div style={{ display:"flex",gap:4,marginBottom:8,background:T.surfaceAlt,borderRadius:8,padding:2,border:"1px solid "+T.borderSoft }}>
        <button
          onClick={function(){setMode("lab");playBeep("tick");}}
          style={{ flex:1,padding:"6px 10px",borderRadius:6,border:"none",fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit",background:mode==="lab"?"rgba(255,145,0,.2)":"transparent",color:mode==="lab"?"#ff9100":T.textDim }}
        >
          🔬 Free Lab
        </button>
        <button
          onClick={function(){setMode("mystery");resetMystery();playBeep("tick");}}
          style={{ flex:1,padding:"6px 10px",borderRadius:6,border:"none",fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit",background:mode==="mystery"?"rgba(0,230,118,.2)":"transparent",color:mode==="mystery"?"#00e676":T.textDim }}
        >
          🕵️ Mystery Sample Quiz
        </button>
      </div>

      {mode === "mystery" && (
        <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8,padding:"6px 10px",borderRadius:8,background:"rgba(0,230,118,.08)",border:"1px solid rgba(0,230,118,.25)" }}>
          <div style={{ fontSize:11,fontWeight:800,color:"#00e676" }}>SAMPLE #UNKNOWN</div>
          <div style={{ fontSize:11,fontWeight:700,color:T.text }}>
            Streak: <span style={{ color:"#ffd700",fontWeight:900 }}>🔥 {mysteryStreak}</span> • Score: <span style={{ color:"#40c4ff",fontWeight:900 }}>{mysteryScore}</span>
          </div>
        </div>
      )}

      <FlameBurnerGraphic
        salt={currentSalt}
        isBurning={isBurning}
        airHoleOpen={airHoleOpen}
        cobaltGlass={cobaltGlass}
        onToggleBurn={function(){
          setIsBurning(!isBurning);
          playBeep(isBurning ? "plop" : "flame");
        }}
        onToggleAirHole={function(){
          setAirHoleOpen(!airHoleOpen);
          playBeep("tick");
        }}
      />

      <div style={{ display:"flex",gap:4,marginTop:8 }}>
        <button
          onClick={function(){
            setIsBurning(!isBurning);
            playBeep(isBurning ? "plop" : "flame");
          }}
          style={{ flex:1.2,padding:"7px 6px",borderRadius:6,fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit",background:isBurning?"rgba(255,23,68,.12)":"rgba(0,230,118,.12)",border:"1px solid "+(isBurning?"rgba(255,23,68,.4)":"rgba(0,230,118,.4)"),color:isBurning?"#ff5252":"#00e676" }}
        >
          {isBurning ? "🧪 Clean Loop (HCl)" : "🔥 Dip & Burn"}
        </button>

        <button
          onClick={function(){
            setCobaltGlass(!cobaltGlass);
            playBeep("tick");
          }}
          style={{ flex:1.2,padding:"7px 6px",borderRadius:6,fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit",background:cobaltGlass?"rgba(61,90,254,.25)":T.surfaceAlt,border:"1px solid "+(cobaltGlass?"#3d5afe":T.borderSoft),color:cobaltGlass?"#82b1ff":T.textDim }}
        >
          {cobaltGlass ? "👓 Cobalt: ON" : "👓 Cobalt Glass"}
        </button>

        <button
          onClick={function(){
            setAirHoleOpen(!airHoleOpen);
            playBeep("tick");
          }}
          style={{ flex:1,padding:"7px 6px",borderRadius:6,fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit",background:T.surfaceAlt,border:"1px solid "+T.borderSoft,color:airHoleOpen?"#40c4ff":"#ff9100" }}
        >
          {airHoleOpen ? "💨 Blue" : "💨 Safety"}
        </button>
      </div>

      {mode === "lab" ? (
        <div>
          <div style={{ margin:"10px 0 4px" }}>
            <div style={{ fontSize:11,color:T.textDim,fontWeight:800,letterSpacing:0.8,marginBottom:6 }}>SELECT CHEMICAL SALT SAMPLE (WATCH GLASSES):</div>
            <div style={{ display:"grid",gridTemplateColumns:"repeat(5,1fr)",gap:4 }}>
              {FLAME_SALTS.map(function(s) {
                var on = saltId === s.id && isBurning;
                return (
                  <button
                    key={s.id}
                    onClick={function(){
                      setSaltId(s.id);
                      setIsBurning(true);
                      playBeep("flame");
                    }}
                    style={{
                      padding:"6px 2px",borderRadius:8,display:"flex",flexDirection:"column",alignItems:"center",gap:2,
                      background:on ? (s.flameOuter+"22") : T.surfaceAlt,
                      border:"1.5px solid "+(on ? s.flameOuter : T.borderSoft),
                      cursor:"pointer",fontFamily:"inherit",
                      boxShadow:on ? ("0 0 8px "+s.flameOuter+"55") : "none",
                      transform:on ? "scale(1.03)" : "scale(1)",
                      transition: "transform 0.15s ease, opacity 0.15s ease, background-color 0.15s ease, border-color 0.15s ease"
                    }}
                  >
                    <div style={{ width:12,height:12,borderRadius:"50%",background:s.flameOuter,boxShadow:"0 0 5px "+s.flameOuter }} />
                    <span style={{ fontSize:11,fontWeight:900,color:on?s.flameOuter:T.text }}>{s.cation}</span>
                    <span style={{ fontSize:11,color:T.textDim }}>{s.salt}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ margin:"8px 0 0",padding:"8px 10px",borderRadius:8,background:currentSalt.flameOuter+"14",border:"1px solid "+currentSalt.flameOuter+"44",display:"flex",alignItems:"center",justifyContent:"space-between" }}>
            <div>
              <div style={{ fontSize:13,fontWeight:900,color:currentSalt.flameOuter }}>
                {currentSalt.metal} ({currentSalt.saltName})
              </div>
              <div style={{ fontSize:11,color:T.textDim,marginTop:1 }}>
                Characteristic Flame: <strong style={{ color:T.text }}>{currentSalt.colorName}</strong>
              </div>
            </div>
            <span style={{ fontSize:20 }}>🔥</span>
          </div>

          <FlameSpectrumBar salt={currentSalt} isBurning={isBurning} T={T}/>
        </div>
      ) : (
        <div style={{ marginTop:10 }}>
          <div style={{ background:T.surfaceAlt,borderRadius:10,padding:12,border:"1px solid "+T.borderSoft }}>
            <div style={{ fontSize:11,fontWeight:800,color:"#ffd700",marginBottom:8 }}>
              IDENTIFY THE METAL CATION FROM THE FLAME & SPECTRAL LINE:
            </div>

            <div style={{ position:"relative",height:14,borderRadius:7,background:"linear-gradient(90deg, #7c4dff 0%, #2979ff 18%, #00e5ff 31%, #00e676 43%, #ffd600 56%, #ff6d00 70%, #d50000 100%)",margin:"6px 0 10px" }}>
              <div style={{
                position:"absolute",
                left:Math.max(2, Math.min(98, ((mysteryTarget.wavelength - 380) / (750 - 380)) * 100)) + "%",
                top:-3,bottom:-3,width:3,borderRadius:1.5,
                background:"#fff",boxShadow:"0 0 6px #fff",transform:"translateX(-50%)"
              }} />
            </div>

            <div style={{ fontSize:11,color:T.textDim,marginBottom:10,textAlign:"center" }}>
              Observed Emission Peak: <strong style={{ color:"#40c4ff" }}>λ ≈ {mysteryTarget.wavelength} nm</strong>
            </div>

            <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:6 }}>
              {mysteryOptions.map(function(opt) {
                var isSelected = mysteryAnswer === opt.id;
                var isCorrect = opt.id === mysteryTarget.id;
                var showResult = mysteryAnswer !== null;

                var bg = T.surfaceAlt;
                var border = T.borderSoft;
                var col = T.text;

                if (showResult) {
                  if (isCorrect) {
                    bg = "rgba(0,230,118,.2)";
                    border = "#00e676";
                    col = "#00e676";
                  } else if (isSelected) {
                    bg = "rgba(255,23,68,.2)";
                    border = "#ff5252";
                    col = "#ff5252";
                  }
                }

                return (
                  <button
                    key={opt.id}
                    disabled={mysteryAnswer !== null}
                    onClick={function(){
                      setMysteryAnswer(opt.id);
                      if (opt.id === mysteryTarget.id) {
                        playBeep("achievement");
                        var newStreak = mysteryStreak + 1;
                        setMysteryStreak(newStreak);
                        setMysteryScore(mysteryScore + 10);
                        if (props.awardXP) {
                          props.awardXP(25, "flame_mystery:" + mysteryTarget.id, "Flame ID: " + mysteryTarget.metal);
                          if (newStreak > 0 && newStreak % 3 === 0) {
                            props.awardXP(15, null, "Flame Streak x" + newStreak);
                          }
                        }
                        if (props.markDailyBonusDone && getDailyBonusMission().id === "daily_flame") {
                          props.markDailyBonusDone();
                        }
                        if (props.activeMission && props.activeMission.targetTool === "flame" && props.completeMission) {
                          var reqS = props.activeMission.reqStreak || 3;
                          if (newStreak >= reqS) {
                            props.completeMission(props.activeMission.id, 3);
                          }
                        }
                      } else {
                        playBeep("plop");
                        setMysteryStreak(0);
                      }
                    }}
                    style={{
                      padding:"10px 8px",borderRadius:8,fontSize:12,fontWeight:800,
                      background:bg,border:"1.5px solid "+border,color:col,
                      cursor:mysteryAnswer===null?"pointer":"default",fontFamily:"inherit",
                      textAlign:"center"
                    }}
                  >
                    <div>{opt.metal}</div>
                    <div style={{ fontSize:11,color:T.textDim,marginTop:2 }}>{opt.cation} • {opt.salt}</div>
                  </button>
                );
              })}
            </div>

            {mysteryAnswer !== null && (
              <div style={{ marginTop:12,padding:10,borderRadius:8,background:mysteryAnswer===mysteryTarget.id?"rgba(0,230,118,.1)":"rgba(255,82,82,.1)",border:"1px solid "+(mysteryAnswer===mysteryTarget.id?"#00e676":"#ff5252") }}>
                <div style={{ fontSize:12,fontWeight:900,color:mysteryAnswer===mysteryTarget.id?"#00e676":"#ff5252",marginBottom:4 }}>
                  {mysteryAnswer === mysteryTarget.id ? "🎉 CORRECT!" : "❌ INCORRECT!"}
                </div>
                <div style={{ fontSize:11,color:T.text,lineHeight:1.3 }}>
                  This was <strong>{mysteryTarget.metal} ({mysteryTarget.cation})</strong> which emits at <strong>{mysteryTarget.wavelength} nm</strong> producing a <strong>{mysteryTarget.colorName}</strong> flame.
                </div>
                <div style={{ fontSize:11,color:T.textDim,marginTop:4,fontStyle:"italic" }}>
                  {mysteryTarget.fact}
                </div>
                <button
                  onClick={resetMystery}
                  style={{
                    marginTop:8,width:"100%",padding:8,borderRadius:6,border:"none",
                    background:"linear-gradient(135deg,#00e676,#00b248)",
                    color:"#000",fontSize:12,fontWeight:900,cursor:"pointer",fontFamily:"inherit"
                  }}
                >
                  NEXT MYSTERY SAMPLE ➔
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══ ACID-BASE TITRATION SIMULATOR ═══ */
function calcTitrationPH(volAdded) {
  var v = Math.max(0, Math.min(50, volAdded));
  var initialMolesH = 20.0 * 1e-4; // 20 mL * 0.1 M = 0.0020 mol
  var addedMolesOH = v * 1e-4;     // v mL * 0.1 M
  var totalVolL = (20.0 + v) * 0.001;

  if (Math.abs(v - 20.0) < 0.05) {
    return 7.00;
  }
  if (v < 20.0) {
    var unreactedH = initialMolesH - addedMolesOH;
    var concH = unreactedH / totalVolL;
    var ph = -Math.log10(concH);
    return Math.max(1.0, Math.min(6.95, Math.round(ph * 100) / 100));
  } else {
    var excessOH = addedMolesOH - initialMolesH;
    var concOH = excessOH / totalVolL;
    var poh = -Math.log10(concOH);
    var ph = 14.0 - poh;
    return Math.max(7.05, Math.min(13.0, Math.round(ph * 100) / 100));
  }
}

function getIndicatorColor(indicator, ph) {
  if (indicator === "phenol") {
    if (ph < 8.2) return "rgba(255,255,255,0.08)";
    if (ph < 8.7) return "rgba(255,182,193,0.65)";
    if (ph < 10.0) return "rgba(240,98,146,0.85)";
    return "rgba(216,27,96,0.92)";
  }
  if (indicator === "methyl") {
    if (ph < 3.2) return "rgba(229,57,53,0.85)";
    if (ph < 4.4) return "rgba(251,140,0,0.85)";
    return "rgba(253,216,53,0.85)";
  }
  if (ph <= 2) return "rgba(211,47,47,0.9)";
  if (ph <= 4) return "rgba(251,140,0,0.9)";
  if (ph <= 6) return "rgba(253,216,53,0.9)";
  if (ph <= 8) return "rgba(67,160,71,0.9)";
  if (ph <= 10) return "rgba(30,136,229,0.9)";
  return "rgba(123,31,162,0.9)";
}

function TitrationApparatus(props) {
  var vol = props.vol;
  var ph = props.ph;
  var color = props.color;
  var isDripping = props.isDripping;
  var stirrerOn = props.stirrerOn;
  var T = props.T;

  var buretteLiquidTop = 16 + (vol / 50) * 80;
  var flaskLiquidTop = 175 - (vol / 50) * 16;

  return (
    <div style={{ position:"relative",width:"100%",height:220,borderRadius:12,overflow:"hidden",background:"radial-gradient(ellipse at 50% 90%, #0d1629 0%, #060814 85%)",border:"1.5px solid #1e293b",boxShadow:"inset 0 2px 10px rgba(0,0,0,.6)" }}>
      <svg width="100%" height="100%" viewBox="0 0 320 220" preserveAspectRatio="xMidYMid meet">
        <defs>
          <linearGradient id="buretteGlass" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="rgba(255,255,255,0.08)" />
            <stop offset="40%" stopColor="rgba(255,255,255,0.25)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0.08)" />
          </linearGradient>
          <linearGradient id="titrantLiq" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#40c4ff" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#00b0ff" stopOpacity="0.6" />
          </linearGradient>
          <clipPath id="flaskClip">
            <path d="M 152 135 L 152 144 L 118 195 Q 116 199 122 199 L 198 199 Q 204 199 202 195 L 168 144 L 168 135 Z" />
          </clipPath>
        </defs>

        <rect x="50" y="202" width="220" height="8" rx="2" fill="#37474f" stroke="#263238" strokeWidth="1" />
        <rect x="62" y="10" width="8" height="194" rx="2" fill="#78909c" stroke="#455a64" strokeWidth="1" />

        <rect x="68" y="55" width="86" height="5" rx="1.5" fill="#546e7a" stroke="#37474f" strokeWidth="0.8" />
        <rect x="148" y="50" width="24" height="15" rx="3" fill="#37474f" stroke="#263238" strokeWidth="1" />

        <rect x="105" y="196" width="110" height="6" rx="2" fill="#fafafa" stroke="#cfd8dc" strokeWidth="1" />

        <rect x="154" y="12" width="12" height="92" rx="2" fill="url(#buretteGlass)" stroke="rgba(255,255,255,0.4)" strokeWidth="1.2" />
        <rect x="155.5" y={buretteLiquidTop} width="9" height={Math.max(0, 102 - buretteLiquidTop)} fill="url(#titrantLiq)" style={{ transition: "transform 0.2s ease, opacity 0.2s ease, background-color 0.2s ease, border-color 0.2s ease" }} />

        {[20, 35, 50, 65, 80, 95].map(function(y, i) {
          return (
            <g key={i}>
              <line x1="154" y1={y} x2="159" y2={y} stroke="rgba(255,255,255,0.6)" strokeWidth="0.8" />
              <text x="150" y={y+2.5} fontSize="9" fill="#90a4ae" textAnchor="end" fontFamily="inherit">{i * 10}</text>
            </g>
          );
        })}

        <rect x="152" y="104" width="16" height="6" rx="1" fill="#455a64" stroke="#263238" strokeWidth="0.8" />
        <line
          x1={isDripping ? 160 : 153} y1={isDripping ? 101 : 107}
          x2={isDripping ? 160 : 167} y2={isDripping ? 113 : 107}
          stroke={isDripping ? "#00e676" : "#ff5252"} strokeWidth="3" strokeLinecap="round"
        />

        <path d="M 158 110 L 160 124 L 162 110 Z" fill="rgba(255,255,255,0.3)" stroke="rgba(255,255,255,0.5)" strokeWidth="0.8" />

        {isDripping && (
          <g>
            <circle cx="160" cy="128" r="2.2" fill="#00b0ff" opacity="0.9">
              <animate attributeName="cy" values="124;158" dur="0.38s" repeatCount="indefinite" />
              <animate attributeName="opacity" values="1;1;0" dur="0.38s" repeatCount="indefinite" />
            </circle>
            <ellipse cx="160" cy={flaskLiquidTop} rx="8" ry="2" fill="none" stroke="#fff" opacity="0.7">
              <animate attributeName="rx" values="2;16" dur="0.38s" repeatCount="indefinite" />
              <animate attributeName="opacity" values="0.8;0" dur="0.38s" repeatCount="indefinite" />
            </ellipse>
          </g>
        )}

        <path
          d="M 152 135 L 152 144 L 118 195 Q 116 199 122 199 L 198 199 Q 204 199 202 195 L 168 144 L 168 135 Z"
          fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" strokeLinejoin="round"
        />
        <line x1="150" y1="135" x2="170" y2="135" stroke="rgba(255,255,255,0.55)" strokeWidth="2" strokeLinecap="round" />

        <g clipPath="url(#flaskClip)">
          <rect
            x="110" y={flaskLiquidTop} width="100" height={205 - flaskLiquidTop}
            fill={color} style={{ transition:"fill 0.35s ease, y 0.2s ease" }}
          />
          <path
            d={"M 115 " + flaskLiquidTop + " Q 160 " + (flaskLiquidTop-2) + " 205 " + flaskLiquidTop}
            fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="1"
          />

          {stirrerOn && (
            <g style={{ transformOrigin:"160px 194px" }}>
              <rect x="152" y="192" width="16" height="4" rx="2" fill="#ffffff" stroke="#90a4ae" strokeWidth="0.8">
                <animateTransform attributeName="transform" type="rotate" from="0 160 194" to="360 160 194" dur="0.22s" repeatCount="indefinite" />
              </rect>
              <circle cx="160" cy={flaskLiquidTop + 6} r="4" fill="none" stroke="rgba(255,255,255,0.3)" strokeDasharray="3,3">
                <animateTransform attributeName="transform" type="rotate" from="0 160 178" to="360 160 178" dur="0.4s" repeatCount="indefinite" />
              </circle>
            </g>
          )}
        </g>

        <path d="M 126 188 L 154 148" stroke="rgba(255,255,255,0.2)" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </div>
  );
}

function TitrationCurveGraph(props) {
  var history = props.history;
  var currentVol = props.currentVol;
  var currentPH = props.currentPH;
  var T = props.T;

  var W = 300, H = 110;
  var pad = { l:28, r:10, t:10, b:20 };
  var iw = W - pad.l - pad.r;
  var ih = H - pad.t - pad.b;

  function px(v) { return pad.l + (v / 40.0) * iw; }
  function py(ph) { return pad.t + ih - (ph / 14.0) * ih; }

  var pathD = "";
  if (history && history.length > 0) {
    pathD = history.map(function(pt, i) {
      return (i === 0 ? "M " : "L ") + px(pt.v) + " " + py(pt.ph);
    }).join(" ");
  }

  return (
    <div style={{ background:T.surfaceAlt,borderRadius:10,padding:"8px 10px",margin:"10px 0 0",border:"1px solid "+T.borderSoft }}>
      <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:4 }}>
        <div style={{ fontSize:11,fontWeight:800,color:"#40c4ff" }}>TITRATION CURVE (pH vs mL)</div>
        <div style={{ fontSize:11,fontWeight:900,color:currentPH>=7?"#00e676":"#ff5252" }}>
          pH {currentPH.toFixed(2)} • {currentVol.toFixed(1)} mL
        </div>
      </div>

      <svg width="100%" height={H} viewBox={"0 0 "+W+" "+H} preserveAspectRatio="xMidYMid meet">
        <line x1={pad.l} y1={py(7)} x2={W-pad.r} y2={py(7)} stroke="rgba(0,230,118,0.3)" strokeDasharray="3,3" strokeWidth="0.8" />
        <text x={pad.l-3} y={py(7)+3} fontSize="10" fill="#00e676" textAnchor="end" fontFamily="inherit">7.0</text>

        <text x={pad.l-3} y={pad.t+6} fontSize="10" fill={T.textDim} textAnchor="end" fontFamily="inherit">14</text>
        <text x={pad.l-3} y={pad.t+ih} fontSize="10" fill={T.textDim} textAnchor="end" fontFamily="inherit">0</text>

        <line x1={px(20)} y1={pad.t} x2={px(20)} y2={pad.t+ih} stroke="rgba(255,215,0,0.35)" strokeDasharray="2,2" strokeWidth="0.8" />
        <text x={px(20)} y={pad.t+ih+14} fontSize="10" fill="#ffd700" textAnchor="middle" fontFamily="inherit">20 mL (Eq)</text>

        {[0, 10, 20, 30, 40].map(function(v) {
          if (v === 20) return null;
          return (
            <text key={v} x={px(v)} y={pad.t+ih+14} fontSize="10" fill={T.textDim} textAnchor="middle" fontFamily="inherit">{v}</text>
          );
        })}

        {pathD && (
          <path d={pathD} fill="none" stroke="#40c4ff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        )}

        <circle cx={px(Math.min(40, currentVol))} cy={py(currentPH)} r="3.5" fill="#ff1744" stroke="#fff" strokeWidth="1">
          <animate attributeName="r" values="3.5;5;3.5" dur="1s" repeatCount="indefinite" />
        </circle>
      </svg>
    </div>
  );
}

function TitrationView(props) {
  var T = props.T;
  var [vol, setVol] = useState(0.0);
  var [indicator, setIndicator] = useState("phenol");
  var [isDripping, setIsDripping] = useState(false);
  var [stirrerOn, setStirrerOn] = useState(true);
  var [history, setHistory] = useState(function() {
    return [{ v: 0.0, ph: calcTitrationPH(0.0) }];
  });
  var [evaluation, setEvaluation] = useState(null);

  var ph = calcTitrationPH(vol);
  var color = getIndicatorColor(indicator, ph);

  useEffect(function() {
    if (!isDripping) return;
    var timer = setInterval(function() {
      setVol(function(prev) {
        if (prev >= 40.0) {
          setIsDripping(false);
          return 40.0;
        }
        var step = (prev >= 18.0 && prev <= 22.0) ? 0.25 : 0.5;
        var next = Math.round((prev + step) * 100) / 100;
        if (next > 40.0) next = 40.0;
        var nextPH = calcTitrationPH(next);
        setHistory(function(h) { return h.concat({ v: next, ph: nextPH }); });
        try { playBeep("plop"); } catch(e){}
        return next;
      });
    }, 180);
    return function() { clearInterval(timer); };
  }, [isDripping]);

  function addVolume(amount) {
    if (vol >= 40.0) return;
    var next = Math.round((vol + amount) * 10) / 10;
    if (next > 40.0) next = 40.0;
    setVol(next);
    var nextPH = calcTitrationPH(next);
    setHistory(function(h) { return h.concat({ v: next, ph: nextPH }); });
    try { playBeep("plop"); } catch(e){}
  }

  function resetTitration() {
    setIsDripping(false);
    setVol(0.0);
    setEvaluation(null);
    setHistory([{ v: 0.0, ph: calcTitrationPH(0.0) }]);
    try { playBeep("tick"); } catch(e){}
  }

  function evaluateTitration() {
    setIsDripping(false);
    var diff = Math.abs(vol - 20.0);
    if (diff <= 0.3) {
      try { playBeep("achievement"); } catch(e){}
      setEvaluation({
        grade: "A+ MASTER TITRATOR!",
        color: "#00e676",
        msg: "Perfection! You caught the exact persistent faint-pink equivalence point at " + vol.toFixed(1) + " mL (Error: ±" + ((diff/20)*100).toFixed(1) + "%). Stoichiometric moles HCl = NaOH!"
      });
      if (props.awardXP) {
        props.awardXP(55, "titration_grade_a", "Master Titration A+");
      }
      if (props.markDailyBonusDone && getDailyBonusMission().id === "daily_titration") {
        props.markDailyBonusDone();
      }
      if (props.activeMission && props.activeMission.targetTool === "titration" && props.completeMission) {
        var altOk = !props.activeMission.reqAltIndicator || indicator !== "phenol";
        props.completeMission(props.activeMission.id, altOk ? 3 : 2);
      }
    } else if (diff <= 1.0) {
      try { playBeep("achievement"); } catch(e){}
      setEvaluation({
        grade: "GRADE B: VERY GOOD",
        color: "#40c4ff",
        msg: "Close titration! Stopped at " + vol.toFixed(1) + " mL (Target: 20.0 mL). Minor overshoot/undershoot."
      });
      if (props.awardXP) {
        props.awardXP(25, "titration_grade_b", "Titration Grade B");
      }
      if (props.markDailyBonusDone && getDailyBonusMission().id === "daily_titration") {
        props.markDailyBonusDone();
      }
    } else if (vol < 19.0) {
      try { playBeep("plop"); } catch(e){}
      setEvaluation({
        grade: "UNDER-TITRATED (ACIDIC)",
        color: "#ffd600",
        msg: "Stopped too early at " + vol.toFixed(1) + " mL. Still excess H+ in flask (pH " + ph.toFixed(1) + "). Add more base."
      });
    } else {
      try { playBeep("plop"); } catch(e){}
      setEvaluation({
        grade: "OVER-TITRATED (DARK PINK)",
        color: "#ff5252",
        msg: "Overshot endpoint at " + vol.toFixed(1) + " mL! The solution turned dark magenta from excess OH- ions."
      });
    }
  }

  return (
    <div style={{ padding:"10px 12px 24px" }}>
      <div style={{ display:"flex",alignItems:"center",gap:4,marginBottom:8,overflowX:"auto" }}>
        <span style={{ fontSize:11,fontWeight:800,color:T.textDim,marginRight:4 }}>INDICATOR:</span>
        {[
          ["phenol", "Phenolphthalein", "#ea80fc"],
          ["methyl", "Methyl Orange", "#ff9800"],
          ["universal", "Universal Rainbow", "#00e676"]
        ].map(function(ind) {
          var on = indicator === ind[0];
          return (
            <button
              key={ind[0]}
              onClick={function(){setIndicator(ind[0]);playBeep("tick");}}
              style={{
                flex:1,padding:"5px 8px",borderRadius:12,fontSize:11,fontWeight:800,
                cursor:"pointer",fontFamily:"inherit",whiteSpace:"nowrap",
                background:on?(ind[2]+"22"):T.surfaceAlt,
                border:"1px solid "+(on?ind[2]:T.borderSoft),
                color:on?ind[2]:T.textDim
              }}
            >
              {ind[1]}
            </button>
          );
        })}
      </div>

      <TitrationApparatus
        vol={vol}
        ph={ph}
        color={color}
        isDripping={isDripping}
        stirrerOn={stirrerOn}
        T={T}
      />

      <div style={{ display:"flex",gap:6,margin:"8px 0" }}>
        <div style={{ flex:1,background:T.surfaceAlt,borderRadius:8,padding:"6px 8px",border:"1px solid "+T.borderSoft,textAlign:"center" }}>
          <div style={{ fontSize:11,color:T.textDim,fontWeight:700 }}>TITRANT ADDED</div>
          <div style={{ fontSize:15,fontWeight:900,color:"#40c4ff" }}>{vol.toFixed(2)} <span style={{ fontSize:11 }}>mL</span></div>
        </div>
        <div style={{ flex:1,background:T.surfaceAlt,borderRadius:8,padding:"6px 8px",border:"1px solid "+((vol >= 19.0 && vol <= 21.0) ? "#ffd700" : T.borderSoft),textAlign:"center",transition:"border-color 0.2s ease" }}>
          <div style={{ fontSize:11,color:(vol >= 19.0 && vol <= 21.0) ? "#ffd700" : T.textDim,fontWeight:700 }}>
            {vol >= 19.0 && vol <= 21.0 ? "⚡ NEAR EQ POINT" : "SOLUTION pH"}
          </div>
          <div style={{
            fontSize:15,fontWeight:900,
            color:ph>=8.2?"#ff4081":ph>=7?"#00e676":"#ff5252",
            transform: (vol >= 19.0 && vol <= 21.0 && isDripping) ? ("translateX(" + ((Math.round(vol * 100) % 2 === 0) ? "-1.5px" : "1.5px") + ")") : "none"
          }}>{ph.toFixed(2)}</div>
        </div>
        <div style={{ flex:1,background:T.surfaceAlt,borderRadius:8,padding:"6px 8px",border:"1px solid "+T.borderSoft,textAlign:"center" }}>
          <div style={{ fontSize:11,color:T.textDim,fontWeight:700 }}>ANALYTE</div>
          <div style={{ fontSize:12,fontWeight:800,color:T.text,marginTop:2 }}>20 mL HCl</div>
        </div>
      </div>

      <button
        onMouseDown={function(){ if (vol < 40.0) { setIsDripping(true); playBeep("tick"); } }}
        onMouseUp={function(){ setIsDripping(false); }}
        onMouseLeave={function(){ setIsDripping(false); }}
        onTouchStart={function(e){ e.preventDefault(); if (vol < 40.0) { setIsDripping(true); playBeep("tick"); } }}
        onTouchEnd={function(){ setIsDripping(false); }}
        onTouchCancel={function(){ setIsDripping(false); }}
        disabled={vol>=40.0}
        style={{
          width:"100%",padding:"10px 8px",marginBottom:6,borderRadius:8,fontSize:12,fontWeight:900,cursor:vol>=40.0?"default":"pointer",fontFamily:"inherit",
          userSelect:"none",WebkitUserSelect:"none",touchAction:"none",
          background:isDripping?"linear-gradient(135deg,#00b0ff,#00e5ff)":"rgba(0,229,255,0.14)",
          border:"1.5px solid "+(isDripping?"#00e5ff":"rgba(0,229,255,0.45)"),
          color:isDripping?"#000":"#00e5ff",
          boxShadow:isDripping?"0 0 16px rgba(0,229,255,0.45)":"none",
          transition: "transform 0.15s ease, opacity 0.15s ease, background-color 0.15s ease, border-color 0.15s ease"
        }}
      >
        {isDripping ? "💧 DRIPPING PRECISION DROPS... (RELEASE TO STOP)" : "💧 HOLD TO DRIP (PRECISION BURETTE)"}
      </button>

      <div style={{ display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:4 }}>
        <button
          onClick={function(){addVolume(0.5)}}
          disabled={vol>=40.0}
          style={{ padding:"8px 2px",borderRadius:6,fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit",background:T.surfaceAlt,border:"1px solid "+T.borderSoft,color:"#00e676" }}
        >
          +0.5 mL
        </button>
        <button
          onClick={function(){addVolume(1.0)}}
          disabled={vol>=40.0}
          style={{ padding:"8px 2px",borderRadius:6,fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit",background:T.surfaceAlt,border:"1px solid "+T.borderSoft,color:"#40c4ff" }}
        >
          +1.0 mL
        </button>
        <button
          onClick={function(){addVolume(5.0)}}
          disabled={vol>=40.0}
          style={{ padding:"8px 2px",borderRadius:6,fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit",background:T.surfaceAlt,border:"1px solid "+T.borderSoft,color:"#a855f7" }}
        >
          +5.0 mL
        </button>
        <button
          onClick={resetTitration}
          style={{ padding:"8px 2px",borderRadius:6,fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit",background:T.surfaceAlt,border:"1px solid "+T.borderSoft,color:T.textDim }}
        >
          🔄 Reset
        </button>
      </div>

      <div style={{ display:"flex",gap:4,marginTop:6 }}>
        <button
          onClick={function(){setStirrerOn(!stirrerOn);playBeep("tick");}}
          style={{ flex:1,padding:"7px",borderRadius:6,fontSize:11,fontWeight:700,cursor:"pointer",fontFamily:"inherit",background:T.surfaceAlt,border:"1px solid "+T.borderSoft,color:stirrerOn?"#ffd700":T.textDim }}
        >
          {stirrerOn ? "🌀 Stirrer: ON" : "⚪ Stirrer: OFF"}
        </button>
        <button
          onClick={evaluateTitration}
          style={{ flex:1.5,padding:"7px",borderRadius:6,fontSize:11,fontWeight:900,cursor:"pointer",fontFamily:"inherit",background:"linear-gradient(135deg,#00e676,#00b248)",color:"#000",border:"none" }}
        >
          🎯 Check Endpoint!
        </button>
      </div>

      {evaluation && (
        <div style={{ marginTop:8,padding:10,borderRadius:8,background:evaluation.color+"14",border:"1.5px solid "+evaluation.color }}>
          <div style={{ fontSize:12,fontWeight:900,color:evaluation.color }}>{evaluation.grade}</div>
          <div style={{ fontSize:11,color:T.text,lineHeight:1.3,marginTop:3 }}>{evaluation.msg}</div>
        </div>
      )}

      <TitrationCurveGraph
        history={history}
        currentVol={vol}
        currentPH={ph}
        T={T}
      />
    </div>
  );
}


/* ═══════════════════════════════════════════════════════════════════════
   PINTEREST TRENDING: MOLE DAY & MOLE PROJECTS STUDIO
   Keywords: chemistry ideas, mole chemistry, stuffed mole, 
             chemistry mole, a mole, mole chemistry project, 
             mole day, mole project, project chemistry, 
             mole project chemistry, mole day projects, mole drawing
   ═══════════════════════════════════════════════════════════════════════ */

/* ─── FULL-SCREEN CELEBRATION CONFETTI ENGINE ─── */
function triggerConfettiBurst(originX, originY) {
  try {
    var canvas = document.getElementById("labcraft-confetti-canvas");
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.id = "labcraft-confetti-canvas";
      canvas.style.position = "fixed";
      canvas.style.top = "0";
      canvas.style.left = "0";
      canvas.style.width = "100%";
      canvas.style.height = "100%";
      canvas.style.pointerEvents = "none";
      canvas.style.zIndex = "999999";
      document.body.appendChild(canvas);
    }
    var ctx = canvas.getContext("2d");
    var w = canvas.width = window.innerWidth;
    var h = canvas.height = window.innerHeight;
    var colors = ["#00e676", "#00e5ff", "#ffd700", "#ff4081", "#7e57c2", "#ff9100", "#ffffff"];
    var particles = [];
    var ox = originX != null ? originX : w / 2;
    var oy = originY != null ? originY : h / 3;
    for (var i = 0; i < 95; i++) {
      var angle = Math.random() * Math.PI * 2;
      var speed = Math.random() * 9 + 4;
      particles.push({
        x: ox,
        y: oy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 3.5,
        color: colors[Math.floor(Math.random() * colors.length)],
        size: Math.random() * 8 + 4,
        rot: Math.random() * 360,
        vr: (Math.random() - 0.5) * 14,
        life: 1,
        decay: Math.random() * 0.016 + 0.011
      });
    }
    function render() {
      ctx.clearRect(0, 0, w, h);
      var alive = false;
      for (var j = 0; j < particles.length; j++) {
        var p = particles[j];
        if (p.life > 0) {
          alive = true;
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.24;
          p.rot += p.vr;
          p.life -= p.decay;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate((p.rot * Math.PI) / 180);
          ctx.fillStyle = p.color;
          ctx.globalAlpha = Math.max(0, p.life);
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.72);
          ctx.restore();
        }
      }
      if (alive) {
        requestAnimationFrame(render);
      } else {
        ctx.clearRect(0, 0, w, h);
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      }
    }
    render();
  } catch(e) {}
}

/* ─── STUFFED MOLE SVG MASCOT ─── */
function StuffedMoleSVG(props) {
  var size = props.size || 180;
  var fur = props.fur || "brown";
  var costume = props.costume || "coat";
  var eyewear = props.eyewear || "goggles";
  var prop = props.prop || "flask";
  var animated = props.animated !== false;

  var PALETTES = {
    brown: { fur: "#6d4c41", furDark: "#4e342e", belly: "#a1887f", snout: "#ffccd5", nose: "#3e2723", paws: "#5d4037" },
    white: { fur: "#eceff1", furDark: "#cfd8dc", belly: "#ffffff", snout: "#ffccd5", nose: "#d81b60", paws: "#b0bec5" },
    neon:  { fur: "#00e676", furDark: "#00c853", belly: "#b9f6ca", snout: "#e8f5e9", nose: "#004d40", paws: "#00b248" },
    pink:  { fur: "#f48fb1", furDark: "#ec407a", belly: "#fce4ec", snout: "#ffebee", nose: "#880e4f", paws: "#d81b60" },
    purple:{ fur: "#7e57c2", furDark: "#5e35b1", belly: "#d1c4e9", snout: "#ede7f6", nose: "#311b92", paws: "#512da8" },
    gold:  { fur: "#ffd54f", furDark: "#ffb300", belly: "#fff9c4", snout: "#fffde7", nose: "#e65100", paws: "#ffa000" }
  };
  var c = PALETTES[fur] || PALETTES.brown;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 220 220"
      style={{
        display: "block",
        margin: "0 auto",
        filter: "drop-shadow(0 6px 14px rgba(0,0,0,0.35))",
        animation: animated ? "moleWiggle 3.2s ease-in-out infinite" : "none"
      }}
    >
      <defs>
        <radialGradient id={"moleBellyGrad_" + fur} cx="50%" cy="40%" r="50%">
          <stop offset="0%" stopColor={c.belly} stopOpacity="1" />
          <stop offset="100%" stopColor={c.fur} stopOpacity="0.8" />
        </radialGradient>
        <linearGradient id="flaskLiquidGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#00e5ff" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#00e676" stopOpacity="0.95" />
        </linearGradient>
        <linearGradient id="goggleGlass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="rgba(0,229,255,0.7)" />
          <stop offset="100%" stopColor="rgba(0,230,118,0.5)" />
        </linearGradient>
      </defs>

      {/* Behind layer: Cape / Wizard Back */}
      {costume === "super" && (
        <path d="M 64 100 Q 30 160 48 196 Q 110 178 172 196 Q 190 160 156 100 Z" fill="#d32f2f" stroke="#b71c1c" strokeWidth="2" />
      )}
      {costume === "wizard" && (
        <path d="M 60 105 Q 26 160 40 200 Q 110 185 180 200 Q 194 160 160 105 Z" fill="#1a237e" stroke="#283593" strokeWidth="2" />
      )}

      {/* Feet */}
      <ellipse cx="80" cy="186" rx="14" ry="8" fill={c.furDark} />
      <ellipse cx="140" cy="186" rx="14" ry="8" fill={c.furDark} />

      {/* Chubby Body */}
      <ellipse cx="110" cy="126" rx="58" ry="64" fill={c.fur} stroke={c.furDark} strokeWidth="3" />

      {/* Soft Plush Belly */}
      <ellipse cx="110" cy="136" rx="36" ry="42" fill={"url(#moleBellyGrad_" + fur + ")"} />

      {/* Costume Front */}
      {costume === "coat" && (
        <g>
          <path d="M 54 110 Q 56 175 75 185 L 102 185 Q 92 140 88 116 Z" fill="#ffffff" stroke="#cfd8dc" strokeWidth="1.5" />
          <path d="M 166 110 Q 164 175 145 185 L 118 185 Q 128 140 132 116 Z" fill="#ffffff" stroke="#cfd8dc" strokeWidth="1.5" />
          <circle cx="110" cy="148" r="2.5" fill="#455a64" />
          <circle cx="110" cy="164" r="2.5" fill="#455a64" />
          <polygon points="88,116 100,132 94,116" fill="#eceff1" stroke="#b0bec5" strokeWidth="1" />
          <polygon points="132,116 120,132 126,116" fill="#eceff1" stroke="#b0bec5" strokeWidth="1" />
          <rect x="70" y="140" width="14" height="12" rx="2" fill="#eceff1" stroke="#b0bec5" strokeWidth="1" />
          <line x1="73" y1="137" x2="73" y2="141" stroke="#00e676" strokeWidth="1.5" />
          <line x1="77" y1="136" x2="77" y2="141" stroke="#ff4081" strokeWidth="1.5" />
          <line x1="81" y1="137" x2="81" y2="141" stroke="#00e5ff" strokeWidth="1.5" />
        </g>
      )}

      {costume === "super" && (
        <g>
          <polygon points="110,128 126,138 120,158 110,166 100,158 94,138" fill="#ffd700" stroke="#ff9100" strokeWidth="1.5" />
          <text x="110" y="152" fill="#d50000" fontSize="14" fontWeight="900" fontFamily="sans-serif" textAnchor="middle">M</text>
        </g>
      )}

      {costume === "wizard" && (
        <g>
          <text x="80" y="152" fill="#ffd700" fontSize="12">⭐</text>
          <text x="132" y="162" fill="#ffd700" fontSize="10">⭐</text>
          <text x="106" y="168" fill="#ffd700" fontSize="11">🌙</text>
        </g>
      )}

      {costume === "tiedye" && (
        <g opacity="0.85">
          <ellipse cx="110" cy="140" rx="30" ry="34" fill="none" stroke="#ff4081" strokeWidth="4" />
          <ellipse cx="110" cy="140" rx="22" ry="26" fill="none" stroke="#00e5ff" strokeWidth="4" />
          <ellipse cx="110" cy="140" rx="14" ry="18" fill="none" stroke="#ffd700" strokeWidth="4" />
          <ellipse cx="110" cy="140" rx="6" ry="8" fill="#00e676" />
        </g>
      )}

      {costume === "tux" && (
        <g>
          <path d="M 64 118 Q 66 170 82 180 L 102 180 Q 94 140 92 120 Z" fill="#212121" />
          <path d="M 156 118 Q 154 170 138 180 L 118 180 Q 126 140 128 120 Z" fill="#212121" />
          <polygon points="102,118 96,114 96,124" fill="#e53935" />
          <polygon points="118,118 124,114 124,124" fill="#e53935" />
          <circle cx="110" cy="119" r="3" fill="#b71c1c" />
        </g>
      )}

      {costume === "hoodie" && (
        <g>
          <path d="M 60 114 Q 110 124 160 114 Q 158 178 140 184 L 80 184 Q 62 178 60 114 Z" fill="#00897b" stroke="#004d40" strokeWidth="1.5" />
          <path d="M 88 152 L 132 152 L 126 174 L 94 174 Z" fill="#00796b" stroke="#004d40" strokeWidth="1" />
          <line x1="104" y1="120" x2="102" y2="136" stroke="#ffffff" strokeWidth="1.5" />
          <line x1="116" y1="120" x2="118" y2="136" stroke="#ffffff" strokeWidth="1.5" />
        </g>
      )}

      {/* Round Furry Ears */}
      <circle cx="62" cy="66" r="15" fill={c.fur} stroke={c.furDark} strokeWidth="2.5" />
      <circle cx="62" cy="66" r="9" fill={c.snout} />
      <circle cx="158" cy="66" r="15" fill={c.fur} stroke={c.furDark} strokeWidth="2.5" />
      <circle cx="158" cy="66" r="9" fill={c.snout} />

      {/* Head Shape */}
      <ellipse cx="110" cy="88" rx="46" ry="40" fill={c.fur} stroke={c.furDark} strokeWidth="2.5" />

      {/* Snout & Button Nose */}
      <ellipse cx="110" cy="100" rx="24" ry="16" fill={c.snout} stroke="#f48fb1" strokeWidth="1.5" />
      <ellipse cx="110" cy="94" rx="11" ry="7" fill={c.nose} />
      <line x1="84" y1="98" x2="56" y2="94" stroke={c.furDark} strokeWidth="1.5" strokeLinecap="round" />
      <line x1="84" y1="101" x2="54" y2="101" stroke={c.furDark} strokeWidth="1.5" strokeLinecap="round" />
      <line x1="84" y1="104" x2="58" y2="107" stroke={c.furDark} strokeWidth="1.5" strokeLinecap="round" />
      <line x1="136" y1="98" x2="164" y2="94" stroke={c.furDark} strokeWidth="1.5" strokeLinecap="round" />
      <line x1="136" y1="101" x2="166" y2="101" stroke={c.furDark} strokeWidth="1.5" strokeLinecap="round" />
      <line x1="136" y1="104" x2="162" y2="107" stroke={c.furDark} strokeWidth="1.5" strokeLinecap="round" />
      <path d="M 103 103 Q 110 109 117 103" fill="none" stroke={c.nose} strokeWidth="2" strokeLinecap="round" />
      <circle cx="82" cy="104" r="6" fill="#ff4081" opacity="0.35" />
      <circle cx="138" cy="104" r="6" fill="#ff4081" opacity="0.35" />

      {/* Eyes */}
      <g>
        <circle cx="88" cy="80" r="7.5" fill="#1a1a24" />
        <circle cx="90.5" cy="77.5" r="2.6" fill="#ffffff" />
        <circle cx="86.5" cy="82" r="1.2" fill="#ffffff" />

        <circle cx="132" cy="80" r="7.5" fill="#1a1a24" />
        <circle cx="134.5" cy="77.5" r="2.6" fill="#ffffff" />
        <circle cx="130.5" cy="82" r="1.2" fill="#ffffff" />
      </g>

      {/* Eyewear */}
      {eyewear === "goggles" && (
        <g>
          <path d="M 64 78 Q 110 70 156 78" fill="none" stroke="#212121" strokeWidth="4" />
          <circle cx="88" cy="79" r="15" fill="url(#goggleGlass)" stroke="#263238" strokeWidth="3" />
          <path d="M 80 73 A 12 12 0 0 1 96 73" fill="none" stroke="#ffffff" strokeWidth="1.8" opacity="0.75" />
          <circle cx="132" cy="79" r="15" fill="url(#goggleGlass)" stroke="#263238" strokeWidth="3" />
          <path d="M 124 73 A 12 12 0 0 1 140 73" fill="none" stroke="#ffffff" strokeWidth="1.8" opacity="0.75" />
          <line x1="103" y1="79" x2="117" y2="79" stroke="#263238" strokeWidth="4" />
        </g>
      )}

      {eyewear === "glasses" && (
        <g>
          <circle cx="88" cy="79" r="13" fill="none" stroke="#ffd700" strokeWidth="2" />
          <circle cx="132" cy="79" r="13" fill="none" stroke="#ffd700" strokeWidth="2" />
          <path d="M 101 79 Q 110 76 119 79" fill="none" stroke="#ffd700" strokeWidth="2" />
        </g>
      )}

      {eyewear === "sunglasses" && (
        <g>
          <path d="M 72 73 L 104 73 L 100 87 Q 86 91 74 85 Z" fill="#212121" stroke="#000" strokeWidth="1.5" />
          <path d="M 116 73 L 148 73 L 146 85 Q 134 91 120 87 Z" fill="#212121" stroke="#000" strokeWidth="1.5" />
          <line x1="104" y1="75" x2="116" y2="75" stroke="#212121" strokeWidth="3" />
          <line x1="76" y1="76" x2="88" y2="86" stroke="#ffffff" strokeWidth="1.5" opacity="0.6" />
          <line x1="120" y1="76" x2="132" y2="86" stroke="#ffffff" strokeWidth="1.5" opacity="0.6" />
        </g>
      )}

      {/* Left Paw */}
      <circle cx="62" cy="138" r="11" fill={c.paws} stroke={c.furDark} strokeWidth="1.5" />

      {/* Right Paw & Prop */}
      <g>
        {prop === "flask" && (
          <g transform="translate(150, 115)">
            <path d="M 16 0 L 24 0 L 24 10 L 36 32 Q 38 36 32 38 L 8 38 Q 2 36 4 32 L 16 10 Z" fill="rgba(255,255,255,0.3)" stroke="#80deea" strokeWidth="1.5" />
            <path d="M 9 32 L 31 32 Q 34 35 30 36 L 10 36 Q 6 35 9 32 Z" fill="url(#flaskLiquidGrad)" />
            <circle cx="20" cy="22" r="2" fill="#00e5ff" opacity="0.8" />
            <circle cx="16" cy="14" r="1.5" fill="#00e676" opacity="0.8" />
            <circle cx="22" cy="6" r="1.2" fill="#00e5ff" opacity="0.8" />
          </g>
        )}

        {prop === "number" && (
          <g transform="translate(142, 115)">
            <rect x="0" y="0" width="48" height="24" rx="4" fill="#3e2723" stroke="#ffd700" strokeWidth="1.5" />
            <text x="24" y="11" fill="#00e676" fontSize="7" fontWeight="900" fontFamily="monospace" textAnchor="middle">6.022</text>
            <text x="24" y="20" fill="#ffd700" fontSize="7.5" fontWeight="900" fontFamily="monospace" textAnchor="middle">x10²³</text>
          </g>
        )}

        {prop === "scroll" && (
          <g transform="translate(146, 114)">
            <rect x="0" y="0" width="34" height="32" rx="3" fill="#fff8e1" stroke="#ffa000" strokeWidth="1.5" />
            <text x="17" y="10" fill="#ff6d00" fontSize="7" fontWeight="900" fontFamily="sans-serif" textAnchor="middle">PERIODIC</text>
            <text x="17" y="19" fill="#1565c0" fontSize="6.5" fontWeight="800" fontFamily="sans-serif" textAnchor="middle">[ H ] [ He ]</text>
            <text x="17" y="27" fill="#2e7d32" fontSize="6.5" fontWeight="800" fontFamily="sans-serif" textAnchor="middle">[ Li ] [ C ]</text>
          </g>
        )}

        {prop === "test_tube" && (
          <g transform="translate(154, 112) rotate(18)">
            <rect x="4" y="0" width="10" height="34" rx="5" fill="rgba(255,255,255,0.25)" stroke="#b39ddb" strokeWidth="1.5" />
            <rect x="5" y="14" width="8" height="18" rx="4" fill="#7e57c2" />
            <rect x="3" y="0" width="12" height="3" rx="1" fill="#8d6e63" />
          </g>
        )}

        {prop === "marshmallow" && (
          <g transform="translate(152, 108)">
            <line x1="2" y1="36" x2="22" y2="4" stroke="#795548" strokeWidth="2.5" strokeLinecap="round" />
            <rect x="14" y="2" width="14" height="18" rx="4" fill="#ffffff" stroke="#e0e0e0" strokeWidth="1" />
            <ellipse cx="21" cy="4" rx="6" ry="2" fill="#ffe0b2" />
          </g>
        )}

        <circle cx="158" cy="138" r="11" fill={c.paws} stroke={c.furDark} strokeWidth="1.5" />
      </g>
    </svg>
  );
}

/* ─── TAB 1: STUFFED MOLE STUDIO & DIY MAKER ─── */
function StuffedMoleStudio(props) {
  var T = props.T;
  var isLight = T.isLight;

  var [fur, setFur] = useState(function() {
    try {
      var saved = localStorage.getItem("labcraft_mole_custom_mascot");
      return saved ? JSON.parse(saved).fur : "brown";
    } catch(e) { return "brown"; }
  });
  var [costume, setCostume] = useState(function() {
    try {
      var saved = localStorage.getItem("labcraft_mole_custom_mascot");
      return saved ? JSON.parse(saved).costume : "coat";
    } catch(e) { return "coat"; }
  });
  var [eyewear, setEyewear] = useState(function() {
    try {
      var saved = localStorage.getItem("labcraft_mole_custom_mascot");
      return saved ? JSON.parse(saved).eyewear : "goggles";
    } catch(e) { return "goggles"; }
  });
  var [prop, setProp] = useState(function() {
    try {
      var saved = localStorage.getItem("labcraft_mole_custom_mascot");
      return saved ? JSON.parse(saved).prop : "flask";
    } catch(e) { return "flask"; }
  });
  var [name, setName] = useState(function() {
    try {
      var saved = localStorage.getItem("labcraft_mole_custom_mascot");
      return saved ? JSON.parse(saved).name : "Guaca-Mole";
    } catch(e) { return "Guaca-Mole"; }
  });
  var [toast, setToast] = useState("");

  var PUNS = [
    "Guaca-Mole", "Avogadro", "Sir Moles-a-Lot", "Holy Moley",
    "Iron Mole", "Rock 'n' Mole", "Mole-patra", "Doctor Mole-ecule",
    "Sherlock Moles", "Molar Bear"
  ];

  var FURS = [
    { id: "brown", label: "Classic Earth", hex: "#6d4c41" },
    { id: "white", label: "Lab Albino", hex: "#eceff1" },
    { id: "neon",  label: "Neon Chemist", hex: "#00e676" },
    { id: "pink",  label: "Cotton Candy", hex: "#f48fb1" },
    { id: "purple",label: "Cosmic Glow", hex: "#7e57c2" },
    { id: "gold",  label: "Golden Aurum", hex: "#ffd54f" }
  ];

  var COSTUMES = [
    { id: "coat", label: "🥼 Lab Coat" },
    { id: "super", label: "🦸 Super Mole" },
    { id: "wizard", label: "🧙 Wizard Cloak" },
    { id: "tiedye", label: "🌀 Tie-Dye Shirt" },
    { id: "tux", label: "👔 Gentle-Mole" },
    { id: "hoodie", label: "🧤 Cozy Hoodie" },
    { id: "none", label: "🧸 Pure Stuffed" }
  ];

  var EYEWEAR = [
    { id: "goggles", label: "🥽 Safety Goggles" },
    { id: "glasses", label: "👓 Wire Spectacles" },
    { id: "sunglasses", label: "🕶️ Cool Shades" },
    { id: "none", label: "✨ Big Sparkle Eyes" }
  ];

  var PROPS = [
    { id: "flask", label: "⚗️ Bubbling Flask" },
    { id: "number", label: "🔢 6.022x10²³ Sign" },
    { id: "scroll", label: "📜 Periodic Scroll" },
    { id: "test_tube", label: "🧪 Magic Tube" },
    { id: "marshmallow", label: "🍡 Marshmallow" },
    { id: "none", label: "🐾 Free Paws" }
  ];

  function showToastMsg(msg) {
    setToast(msg);
    setTimeout(function() { setToast(""); }, 2600);
  }

  function randomize() {
    playBeep("mole_squeak");
    var rf = FURS[Math.floor(Math.random() * FURS.length)].id;
    var rc = COSTUMES[Math.floor(Math.random() * COSTUMES.length)].id;
    var re = EYEWEAR[Math.floor(Math.random() * EYEWEAR.length)].id;
    var rp = PROPS[Math.floor(Math.random() * PROPS.length)].id;
    var rn = PUNS[Math.floor(Math.random() * PUNS.length)];
    setFur(rf); setCostume(rc); setEyewear(re); setProp(rp); setName(rn);
    triggerConfettiBurst();
  }

  function saveMascot() {
    try {
      var data = { fur: fur, costume: costume, eyewear: eyewear, prop: prop, name: name };
      localStorage.setItem("labcraft_mole_custom_mascot", JSON.stringify(data));
      localStorage.setItem("labcraft_mole_crafted", "true");
      playBeep("achievement");
      triggerConfettiBurst();
      showToastMsg("✨ Saved as your official Lab Mascot!");
      maybeShowInterstitial(false);
    } catch(e) {}
  }

  function copyShareCard() {
    var text = "🐹 Meet my Chemistry Stuffed Mole: " + name + "!\n" +
               "Celebrating Mole Day & Avogadro's Number: 1 mol = 6.022 x 10²³ particles!\n" +
               "#stuffedmole #molechemistry #moleday #chemistryideas #amole #moleproject";
    shareToSocial(text, "My Chemistry Mole: " + name);
    playBeep("tick");
    triggerConfettiBurst();
  }

  function downloadCardPNG() {
    playBeep("mole_celebrate");
    triggerConfettiBurst();
    showToastMsg("📥 Generating Stuffed Mole Polaroid Card...");

    try {
      var canvas = document.createElement("canvas");
      canvas.width = 540;
      canvas.height = 680;
      var ctx = canvas.getContext("2d");

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 540, 680);
      ctx.strokeStyle = "#e0e0e0";
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 536, 676);

      var bgGrad = ctx.createLinearGradient(30, 30, 510, 510);
      bgGrad.addColorStop(0, "#0d1b2a");
      bgGrad.addColorStop(1, "#1b263b");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(30, 30, 480, 480);

      ctx.strokeStyle = "rgba(0, 230, 118, 0.08)";
      ctx.lineWidth = 1;
      for (var x = 30; x <= 510; x += 30) {
        ctx.beginPath(); ctx.moveTo(x, 30); ctx.lineTo(x, 510); ctx.stroke();
      }
      for (var y = 30; y <= 510; y += 30) {
        ctx.beginPath(); ctx.moveTo(30, y); ctx.lineTo(510, y); ctx.stroke();
      }

      ctx.fillStyle = "#00e676";
      ctx.font = "bold 16px monospace";
      ctx.textAlign = "center";
      ctx.fillText("🧪 LAB CRAFT • MOLE MASCOT", 270, 64);

      var svgEl = document.querySelector("#mole-mascot-preview-svg svg").cloneNode(true);
      // A standalone SVG image needs its own namespace and size
      svgEl.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      svgEl.setAttribute("width", "540");
      svgEl.setAttribute("height", "540");
      var xml = new XMLSerializer().serializeToString(svgEl);
      var svgBlob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
      var URL = window.URL || window.webkitURL || window;
      var blobURL = URL.createObjectURL(svgBlob);
      var img = new Image();
      img.onload = function() {
        ctx.drawImage(img, 135, 120, 270, 270);

        ctx.fillStyle = "rgba(0, 230, 118, 0.2)";
        ctx.strokeStyle = "#00e676";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(110, 440, 320, 36, 18);
        ctx.fill(); ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 15px monospace";
        ctx.fillText("1 MOLE = 6.022 × 10²³ PARTICLES", 270, 463);

        ctx.fillStyle = "#111827";
        ctx.font = "900 28px monospace";
        ctx.fillText("🐹 " + name, 270, 560);

        ctx.fillStyle = "#e91e63";
        ctx.font = "bold 14px sans-serif";
        ctx.fillText("★ PINTEREST TRENDING • CHEMISTRY MOLE DAY ★", 270, 595);

        ctx.fillStyle = "#6b7280";
        ctx.font = "12px monospace";
        ctx.fillText("#stuffedmole #molechemistry #moleday #chemistryideas", 270, 630);

        var saved = saveImageToDevice(canvas.toDataURL("image/png"), "stuffed-mole-" + (name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "card") + ".png");
        if (!saved) showToastMsg("⚠️ Could not save the image");
        URL.revokeObjectURL(blobURL);
        setTimeout(function() {
          maybeShowInterstitial(true);
        }, 600);
      };
      img.onerror = function() {
        URL.revokeObjectURL(blobURL);
        showToastMsg("⚠️ Could not save the image");
      };
      img.src = blobURL;
    } catch(err) {
      showToastMsg("⚠️ Could not save the image");
    }
  }

  return (
    <div style={{ padding: "10px 14px", maxWidth: 440, margin: "0 auto" }}>
      {toast && (
        <div style={{
          position: "fixed", top: 16, left: "50%", transform: "translateX(-50%)",
          background: "#00e676", color: "#000", fontWeight: 900, fontSize: 13,
          padding: "8px 18px", borderRadius: 20, zIndex: 9999,
          boxShadow: "0 4px 18px rgba(0,230,118,0.5)", animation: "slideDown .3s ease-out"
        }}>
          {toast}
        </div>
      )}

      <div style={{ textAlign: "center", marginBottom: 12 }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "rgba(255,64,129,.14)", padding: "3px 10px", borderRadius: 12, border: "1px solid rgba(255,64,129,.35)", marginBottom: 4 }}>
          <span style={{ fontSize: 13 }}>📌</span>
          <span style={{ fontSize: 11, fontWeight: 900, color: "#ff4081", letterSpacing: 1 }}>PINTEREST TRENDING • STUFFED MOLE</span>
        </div>
        <h2 style={{ fontSize: 20, fontWeight: 900, color: isLight ? "#111" : "#fff", margin: 0 }}>
          🧸 STUFFED MOLE STUDIO
        </h2>
        <p style={{ fontSize: 11, color: T.textDim, margin: "3px 0 0" }}>
          Design your custom plush chemistry mole mascot with lab gear, cute costumes, and pun names!
        </p>
      </div>

      <div style={{
        background: isLight ? "#ffffff" : "linear-gradient(180deg,#121626,#0d111e)",
        border: "2px solid " + (isLight ? "#cfd8dc" : "rgba(255,64,129,.3)"),
        borderRadius: 16,
        padding: "16px 12px 14px",
        boxShadow: "0 8px 24px rgba(0,0,0,.25)",
        position: "relative",
        textAlign: "center"
      }}>
        <button
          onClick={randomize}
          title="Randomize Mascot"
          style={{
            position: "absolute", top: 10, right: 10,
            padding: "5px 10px", borderRadius: 14, fontSize: 11, fontWeight: 800,
            background: "linear-gradient(135deg,#ff4081,#7e57c2)", color: "#fff",
            border: "none", cursor: "pointer", fontFamily: "inherit"
          }}
        >
          🎲 Surprise!
        </button>

        <div id="mole-mascot-preview-svg" style={{ margin: "4px auto 0" }}>
          <StuffedMoleSVG fur={fur} costume={costume} eyewear={eyewear} prop={prop} size={185} />
        </div>

        <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 18, fontWeight: 900, color: isLight ? "#111" : "#00e676" }}>
            {name || "Unnamed Mole"}
          </div>
          <div style={{ fontSize: 11, color: isLight ? "#555" : "#ff4081", fontWeight: 800, letterSpacing: 1, marginTop: 2 }}>
            CHIEF CLASSROOM & LAB MASCOT
          </div>
          <div style={{ display: "inline-block", marginTop: 4, padding: "2px 8px", borderRadius: 10, background: isLight ? "#eef2f7" : "rgba(0,230,118,.1)", border: "1px solid rgba(0,230,118,.3)", fontSize: 11, color: isLight ? "#00897b" : "#00e676", fontWeight: 700 }}>
            1 mol = 6.022 × 10²³ particles
          </div>
        </div>

        <div style={{ display: "flex", gap: 6, marginTop: 12, justifyContent: "center" }}>
          <button
            onClick={downloadCardPNG}
            style={{
              flex: 1.2, padding: "9px 10px", borderRadius: 10,
              background: "linear-gradient(135deg,#00e676,#00b248)",
              border: "none", color: "#000", fontWeight: 900, fontSize: 12,
              cursor: "pointer", fontFamily: "inherit"
            }}
          >
            📥 Download Card (PNG)
          </button>
          <button
            onClick={copyShareCard}
            style={{
              flex: 1, padding: "9px 8px", borderRadius: 10,
              background: isLight ? "#f0f4f8" : "rgba(255,255,255,.06)",
              border: "1px solid " + T.borderSoft, color: T.text, fontWeight: 800, fontSize: 12,
              cursor: "pointer", fontFamily: "inherit"
            }}
          >
            📋 Share
          </button>
          <button
            onClick={saveMascot}
            style={{
              padding: "9px 12px", borderRadius: 10,
              background: "rgba(255,64,129,.12)", border: "1px solid rgba(255,64,129,.4)",
              color: "#ff4081", fontWeight: 800, fontSize: 12,
              cursor: "pointer", fontFamily: "inherit"
            }}
          >
            ⭐ Save
          </button>
        </div>
      </div>

      <div style={{ marginTop: 14 }}>
        <div style={{ marginBottom: 12 }}>
          <label style={{ fontSize: 11, fontWeight: 800, color: T.textDim, display: "block", marginBottom: 5 }}>
            🏷️ MASCOT PUN NAME:
          </label>
          <input
            value={name}
            onChange={function(e) { setName(e.target.value); }}
            placeholder="Type custom name..."
            maxLength={28}
            style={{
              width: "100%", padding: "8px 12px", borderRadius: 8, fontSize: 14, fontWeight: 700,
              border: "1px solid " + T.headerBorder, background: T.surfaceAlt, color: T.text,
              fontFamily: "inherit", outline: "none", boxSizing: "border-box"
            }}
          />
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 6 }}>
            {PUNS.map(function(p) {
              var on = name === p;
              return (
                <button
                  key={p}
                  onClick={function() { setName(p); playBeep("tick"); }}
                  style={{
                    padding: "3px 8px", borderRadius: 6, fontSize: 11, fontWeight: 700,
                    background: on ? "rgba(0,230,118,.2)" : T.surfaceAlt,
                    border: "1px solid " + (on ? "#00e676" : T.borderSoft),
                    color: on ? "#00e676" : T.textDim, cursor: "pointer", fontFamily: "inherit"
                  }}
                >
                  {p}
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ marginBottom: 12 }}>
          <label style={{ fontSize: 11, fontWeight: 800, color: T.textDim, display: "block", marginBottom: 5 }}>
            🎨 FUR COLOR:
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
            {FURS.map(function(f) {
              var on = fur === f.id;
              return (
                <button
                  key={f.id}
                  onClick={function() { setFur(f.id); playBeep("mole_squeak"); }}
                  style={{
                    padding: "6px 8px", borderRadius: 8, fontSize: 11, fontWeight: 700,
                    display: "flex", alignItems: "center", gap: 6,
                    background: on ? "rgba(0,230,118,.15)" : T.surfaceAlt,
                    border: "1.5px solid " + (on ? "#00e676" : T.borderSoft),
                    color: on ? (isLight ? "#000" : "#fff") : T.textDim,
                    cursor: "pointer", fontFamily: "inherit"
                  }}
                >
                  <span style={{ width: 14, height: 14, borderRadius: "50%", background: f.hex, border: "1px solid #000" }} />
                  <span>{f.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ marginBottom: 12 }}>
          <label style={{ fontSize: 11, fontWeight: 800, color: T.textDim, display: "block", marginBottom: 5 }}>
            🥼 OUTFIT & COSTUME:
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 6 }}>
            {COSTUMES.map(function(c) {
              var on = costume === c.id;
              return (
                <button
                  key={c.id}
                  onClick={function() { setCostume(c.id); playBeep("tick"); }}
                  style={{
                    padding: "7px 8px", borderRadius: 8, fontSize: 11, fontWeight: 700,
                    background: on ? "rgba(0,229,255,.15)" : T.surfaceAlt,
                    border: "1.5px solid " + (on ? "#00e5ff" : T.borderSoft),
                    color: on ? "#00e5ff" : T.textDim,
                    cursor: "pointer", fontFamily: "inherit", textAlign: "left"
                  }}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ marginBottom: 12 }}>
          <label style={{ fontSize: 11, fontWeight: 800, color: T.textDim, display: "block", marginBottom: 5 }}>
            🥽 EYEWEAR & GOGGLES:
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 6 }}>
            {EYEWEAR.map(function(e) {
              var on = eyewear === e.id;
              return (
                <button
                  key={e.id}
                  onClick={function() { setEyewear(e.id); playBeep("tick"); }}
                  style={{
                    padding: "7px 8px", borderRadius: 8, fontSize: 11, fontWeight: 700,
                    background: on ? "rgba(255,215,0,.15)" : T.surfaceAlt,
                    border: "1.5px solid " + (on ? "#ffd700" : T.borderSoft),
                    color: on ? "#ffd700" : T.textDim,
                    cursor: "pointer", fontFamily: "inherit", textAlign: "left"
                  }}
                >
                  {e.label}
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ marginBottom: 14 }}>
          <label style={{ fontSize: 11, fontWeight: 800, color: T.textDim, display: "block", marginBottom: 5 }}>
            ⚗️ HANDHELD LAB PROP:
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 6 }}>
            {PROPS.map(function(p) {
              var on = prop === p.id;
              return (
                <button
                  key={p.id}
                  onClick={function() { setProp(p.id); playBeep("tick"); }}
                  style={{
                    padding: "7px 8px", borderRadius: 8, fontSize: 11, fontWeight: 700,
                    background: on ? "rgba(255,64,129,.15)" : T.surfaceAlt,
                    border: "1.5px solid " + (on ? "#ff4081" : T.borderSoft),
                    color: on ? "#ff4081" : T.textDim,
                    cursor: "pointer", fontFamily: "inherit", textAlign: "left"
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── TAB 2: MOLE DRAWING STUDIO ─── */
function MoleDrawingStudio(props) {
  var T = props.T;
  var isLight = T.isLight;
  var canvasRef = useRef(null);
  var [color, setColor] = useState("#00e676");
  var [lineWidth, setLineWidth] = useState(6);
  var [isDrawing, setIsDrawing] = useState(false);
  var [savedDrawings, setSavedDrawings] = useState(function() {
    try {
      var s = localStorage.getItem("labcraft_mole_drawings");
      return s ? JSON.parse(s) : [];
    } catch(e) { return []; }
  });
  var [activeStep, setActiveStep] = useState(0);

  var COLORS = [
    { hex: "#00e676", label: "Neon Green" },
    { hex: "#00e5ff", label: "Cyan Electric" },
    { hex: "#ff4081", label: "Hot Pink" },
    { hex: "#ffd700", label: "Amber Gold" },
    { hex: "#b388ff", label: "Cosmic Purple" },
    { hex: "#ffffff", label: "Pure White" },
    { hex: "#6d4c41", label: "Mole Fur Brown" },
    { hex: "eraser",  label: "🧽 Eraser" }
  ];

  var STEPS = [
    {
      num: 1,
      title: "Step 1: Soft Pear Body",
      tip: "Draw a curved egg or pear shape for the chubby stuffed mole body. Keep the bottom wider than the top!",
      svg: (
        <svg width="60" height="60" viewBox="0 0 100 100">
          <ellipse cx="50" cy="58" rx="32" ry="34" fill="none" stroke="#00e676" strokeWidth="3" strokeDasharray="4,4" />
          <ellipse cx="50" cy="40" rx="24" ry="20" fill="none" stroke="#00e676" strokeWidth="3" strokeDasharray="4,4" />
        </svg>
      )
    },
    {
      num: 2,
      title: "Step 2: Snout, Nose & Whiskers",
      tip: "Add a soft oval snout in the center, a dark button nose on top, and 3 gentle whisker lines on each side!",
      svg: (
        <svg width="60" height="60" viewBox="0 0 100 100">
          <ellipse cx="50" cy="50" rx="16" ry="11" fill="none" stroke="#ff4081" strokeWidth="2.5" />
          <ellipse cx="50" cy="45" rx="7" ry="5" fill="#ff4081" />
          <line x1="32" y1="48" x2="16" y2="46" stroke="#ff4081" strokeWidth="2" />
          <line x1="32" y1="52" x2="14" y2="52" stroke="#ff4081" strokeWidth="2" />
          <line x1="68" y1="48" x2="84" y2="46" stroke="#ff4081" strokeWidth="2" />
          <line x1="68" y1="52" x2="86" y2="52" stroke="#ff4081" strokeWidth="2" />
        </svg>
      )
    },
    {
      num: 3,
      title: "Step 3: Lab Safety Goggles",
      tip: "Draw two giant connected circles around the eyes with a headband strap. Real chemistry safety first!",
      svg: (
        <svg width="60" height="60" viewBox="0 0 100 100">
          <circle cx="36" cy="46" r="13" fill="none" stroke="#00e5ff" strokeWidth="3" />
          <circle cx="64" cy="46" r="13" fill="none" stroke="#00e5ff" strokeWidth="3" />
          <line x1="49" y1="46" x2="51" y2="46" stroke="#00e5ff" strokeWidth="3" />
          <path d="M 23 46 L 10 46 M 77 46 L 90 46" stroke="#00e5ff" strokeWidth="2.5" />
        </svg>
      )
    },
    {
      num: 4,
      title: "Step 4: Lab Coat & Bubbling Flask",
      tip: "Add a crisp V-neck lab coat with collar flaps, and sketch a bubbling conical flask in one furry paw!",
      svg: (
        <svg width="60" height="60" viewBox="0 0 100 100">
          <path d="M 30 35 L 42 55 L 34 75 M 70 35 L 58 55 L 66 75" fill="none" stroke="#ffd700" strokeWidth="2.5" />
          <path d="M 72 50 L 82 72 L 62 72 Z" fill="none" stroke="#00e676" strokeWidth="2" />
          <circle cx="72" cy="62" r="2" fill="#00e676" />
        </svg>
      )
    }
  ];

  useEffect(function() {
    var cv = canvasRef.current;
    if (!cv) return;
    var ctx = cv.getContext("2d");
    ctx.fillStyle = isLight ? "#ffffff" : "#0d111e";
    ctx.fillRect(0, 0, cv.width, cv.height);
    loadStencil();
  }, []);

  function getPos(e) {
    var cv = canvasRef.current;
    var rect = cv.getBoundingClientRect();
    var clientX, clientY;
    if (e.touches && e.touches[0]) {
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = e.clientX;
      clientY = e.clientY;
    }
    var scaleX = cv.width / rect.width;
    var scaleY = cv.height / rect.height;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY
    };
  }

  function startDraw(e) {
    if (e.cancelable) e.preventDefault();
    setIsDrawing(true);
    var p = getPos(e);
    var cv = canvasRef.current;
    var ctx = cv.getContext("2d");
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  }

  function doDraw(e) {
    if (!isDrawing) return;
    if (e.cancelable) e.preventDefault();
    var p = getPos(e);
    var cv = canvasRef.current;
    var ctx = cv.getContext("2d");
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = lineWidth;
    if (color === "eraser") {
      ctx.strokeStyle = isLight ? "#ffffff" : "#0d111e";
    } else {
      ctx.strokeStyle = color;
    }
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }

  function endDraw() {
    setIsDrawing(false);
  }

  function clearCanvas() {
    var cv = canvasRef.current;
    if (!cv) return;
    var ctx = cv.getContext("2d");
    ctx.fillStyle = isLight ? "#ffffff" : "#0d111e";
    ctx.fillRect(0, 0, cv.width, cv.height);
    playBeep("tick");
  }

  function loadStencil() {
    var cv = canvasRef.current;
    if (!cv) return;
    var ctx = cv.getContext("2d");
    ctx.save();
    ctx.strokeStyle = isLight ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.15)";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);

    // Head & Body Stencil
    ctx.beginPath();
    ctx.ellipse(160, 150, 60, 68, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(160, 95, 45, 40, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Ears
    ctx.beginPath();
    ctx.arc(115, 75, 14, 0, Math.PI * 2);
    ctx.arc(205, 75, 14, 0, Math.PI * 2);
    ctx.stroke();

    // Snout
    ctx.beginPath();
    ctx.ellipse(160, 105, 20, 14, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Goggles
    ctx.beginPath();
    ctx.arc(140, 90, 14, 0, Math.PI * 2);
    ctx.arc(180, 90, 14, 0, Math.PI * 2);
    ctx.stroke();

    // Flask
    ctx.beginPath();
    ctx.moveTo(215, 140); ctx.lineTo(235, 175); ctx.lineTo(195, 175); ctx.closePath();
    ctx.stroke();

    ctx.restore();
    playBeep("tick");
  }

  function saveDrawing() {
    var cv = canvasRef.current;
    if (!cv) return;
    var url = cv.toDataURL("image/png");
    var updated = [url].concat(savedDrawings).slice(0, 6);
    setSavedDrawings(updated);
    try {
      localStorage.setItem("labcraft_mole_drawings", JSON.stringify(updated));
    } catch(e) {}
    playBeep("mole_celebrate");
    triggerConfettiBurst();
    maybeShowInterstitial(false);
  }

  function downloadUserDrawing(url) {
    saveImageToDevice(url, "my-mole-drawing-" + Date.now() + ".png");
    setTimeout(function() {
      maybeShowInterstitial(true);
    }, 500);
  }

  function deleteDrawing(idx) {
    var updated = savedDrawings.filter(function(_, i) { return i !== idx; });
    setSavedDrawings(updated);
    try {
      localStorage.setItem("labcraft_mole_drawings", JSON.stringify(updated));
    } catch(e) {}
    playBeep("tick");
  }

  return (
    <div style={{ padding: "10px 14px", maxWidth: 440, margin: "0 auto" }}>
      <div style={{ textAlign: "center", marginBottom: 12 }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "rgba(0,230,118,.12)", padding: "3px 10px", borderRadius: 12, border: "1px solid rgba(0,230,118,.35)", marginBottom: 4 }}>
          <span style={{ fontSize: 13 }}>✏️</span>
          <span style={{ fontSize: 11, fontWeight: 900, color: "#00e676", letterSpacing: 1 }}>PINTEREST TRENDING • MOLE DRAWING</span>
        </div>
        <h2 style={{ fontSize: 20, fontWeight: 900, color: isLight ? "#111" : "#fff", margin: 0 }}>
          🎨 MOLE DRAWING STUDIO
        </h2>
        <p style={{ fontSize: 11, color: T.textDim, margin: "3px 0 0" }}>
          Learn step-by-step how to draw a cute stuffed chemistry mole or sketch your own on the neon canvas!
        </p>
      </div>

      {/* Step by Step Drawing Guide Carousel */}
      <div style={{ background: T.surfaceAlt, border: "1px solid " + T.borderSoft, borderRadius: 12, padding: "10px 12px", marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 900, color: "#00e676" }}>
            HOW TO DRAW A MOLE (STEP {STEPS[activeStep].num} / 4)
          </span>
          <div style={{ display: "flex", gap: 4 }}>
            {STEPS.map(function(s, idx) {
              return (
                <button
                  key={s.num}
                  onClick={function() { setActiveStep(idx); playBeep("tick"); }}
                  style={{
                    width: 22, height: 22, borderRadius: "50%", border: "none",
                    background: activeStep === idx ? "#00e676" : T.surfaceAlt,
                    color: activeStep === idx ? "#000" : T.textDim,
                    fontWeight: 900, fontSize: 11, cursor: "pointer"
                  }}
                >
                  {s.num}
                </button>
              );
            })}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ background: isLight ? "#fff" : "rgba(0,0,0,0.3)", borderRadius: 8, padding: 4, flexShrink: 0 }}>
            {STEPS[activeStep].svg}
          </div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 800, color: isLight ? "#111" : "#fff" }}>
              {STEPS[activeStep].title}
            </div>
            <div style={{ fontSize: 11, color: T.textDim, marginTop: 2, lineHeight: 1.35 }}>
              {STEPS[activeStep].tip}
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Touch/Mouse Canvas */}
      <div style={{
        background: isLight ? "#ffffff" : "#0d111e",
        border: "2px solid " + (isLight ? "#cfd8dc" : "rgba(0,230,118,0.4)"),
        borderRadius: 14, overflow: "hidden",
        boxShadow: "0 6px 20px rgba(0,0,0,.25)",
        textAlign: "center"
      }}>
        <canvas
          ref={canvasRef}
          width={320}
          height={240}
          onMouseDown={startDraw}
          onMouseMove={doDraw}
          onMouseUp={endDraw}
          onMouseLeave={endDraw}
          onTouchStart={startDraw}
          onTouchMove={doDraw}
          onTouchEnd={endDraw}
          style={{ display: "block", margin: "0 auto", width: "100%", maxWidth: 320, height: 240, touchAction: "none", cursor: "crosshair" }}
        />
      </div>

      {/* Palette & Brush Controls */}
      <div style={{ marginTop: 10 }}>
        {/* Colors */}
        <div style={{ display: "flex", gap: 6, justifyContent: "center", flexWrap: "wrap", marginBottom: 8 }}>
          {COLORS.map(function(col) {
            var on = color === col.hex;
            return (
              <button
                key={col.hex}
                onClick={function() { setColor(col.hex); playBeep("tick"); }}
                title={col.label}
                style={{
                  width: 28, height: 28, borderRadius: "50%",
                  background: col.hex === "eraser" ? "#37474f" : col.hex,
                  border: on ? "2.5px solid #fff" : "1px solid rgba(0,0,0,0.3)",
                  boxShadow: on ? "0 0 8px #00e676" : "none",
                  cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 12, color: "#fff"
                }}
              >
                {col.hex === "eraser" ? "🧽" : ""}
              </button>
            );
          })}
        </div>

        {/* Thickness */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, background: T.surfaceAlt, padding: "6px 12px", borderRadius: 10, border: "1px solid " + T.borderSoft }}>
          <span style={{ fontSize: 11, fontWeight: 800, color: T.textDim }}>Brush Size:</span>
          <div style={{ display: "flex", gap: 8 }}>
            {[3, 6, 12].map(function(w) {
              return (
                <button
                  key={w}
                  onClick={function() { setLineWidth(w); playBeep("tick"); }}
                  style={{
                    padding: "3px 10px", borderRadius: 6, fontSize: 11, fontWeight: 800,
                    background: lineWidth === w ? "#00e676" : "transparent",
                    color: lineWidth === w ? "#000" : T.textDim,
                    border: "1px solid " + (lineWidth === w ? "#00e676" : T.borderSoft),
                    cursor: "pointer"
                  }}
                >
                  {w === 3 ? "Fine" : w === 6 ? "Medium" : "Bold"}
                </button>
              );
            })}
          </div>
        </div>

        {/* Canvas Actions */}
        <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
          <button
            onClick={loadStencil}
            style={{
              flex: 1, padding: "8px", borderRadius: 8, fontSize: 11, fontWeight: 800,
              background: T.surfaceAlt, border: "1px solid " + T.borderSoft, color: T.text,
              cursor: "pointer", fontFamily: "inherit"
            }}
          >
            📋 Trace Stencil
          </button>
          <button
            onClick={clearCanvas}
            style={{
              flex: 1, padding: "8px", borderRadius: 8, fontSize: 11, fontWeight: 800,
              background: "rgba(255,80,80,.1)", border: "1px solid rgba(255,80,80,.3)", color: "#ef5350",
              cursor: "pointer", fontFamily: "inherit"
            }}
          >
            🗑️ Clear
          </button>
          <button
            onClick={saveDrawing}
            style={{
              flex: 1.4, padding: "8px", borderRadius: 8, fontSize: 11, fontWeight: 900,
              background: "linear-gradient(135deg,#00e676,#00b248)", border: "none", color: "#000",
              cursor: "pointer", fontFamily: "inherit"
            }}
          >
            ⭐ Save Drawing
          </button>
        </div>
      </div>

      {/* Saved Gallery */}
      {savedDrawings.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 900, color: "#00e676", marginBottom: 6 }}>
            MY SAVED MOLE DRAWINGS ({savedDrawings.length})
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
            {savedDrawings.map(function(url, idx) {
              return (
                <div key={idx} style={{ position: "relative", background: isLight ? "#fff" : "#0d111e", border: "1px solid " + T.borderSoft, borderRadius: 8, overflow: "hidden" }}>
                  <img src={url} alt="Mole drawing" style={{ width: "100%", height: 80, objectFit: "contain", display: "block" }} />
                  <div style={{ display: "flex", borderTop: "1px solid " + T.borderSoft }}>
                    <button
                      onClick={function() { downloadUserDrawing(url); }}
                      title="Download"
                      style={{ flex: 1, padding: "4px", fontSize: 11, background: "transparent", border: "none", color: "#00e676", cursor: "pointer" }}
                    >
                      📥
                    </button>
                    <button
                      onClick={function() { deleteDrawing(idx); }}
                      title="Delete"
                      style={{ flex: 1, padding: "4px", fontSize: 11, background: "transparent", border: "none", color: "#ef5350", cursor: "pointer" }}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── TAB 3: MOLE CHEMISTRY LAB & CONVERTER ─── */
function MoleChemistryLab(props) {
  var T = props.T;
  var isLight = T.isLight;

  var SUBSTANCES = [
    { name: "Water", formula: "H2O", mass: 18.015, state: "Liquid (18 mL = 1 mol)", icon: "💧" },
    { name: "Table Salt", formula: "NaCl", mass: 58.44, state: "Crystal Solid", icon: "🧂" },
    { name: "Glucose", formula: "C6H12O6", mass: 180.16, state: "Energy Sugar", icon: "🍬" },
    { name: "Carbon Dioxide", formula: "CO2", mass: 44.01, state: "Gas at STP", icon: "💨" },
    { name: "Oxygen Gas", formula: "O2", mass: 31.998, state: "Gas at STP", icon: "🫧" },
    { name: "Gold", formula: "Au", mass: 196.97, state: "Precious Metal", icon: "🪙" },
    { name: "Iron", formula: "Fe", mass: 55.845, state: "Magnetic Metal", icon: "⚙️" },
    { name: "Baking Soda", formula: "NaHCO3", mass: 84.007, state: "Volcano Base", icon: "🌋" }
  ];

  var [subIndex, setSubIndex] = useState(0);
  var [moles, setMoles] = useState(1.0);
  var [customFormula, setCustomFormula] = useState("");
  var [customMass, setCustomMass] = useState(null);

  var activeSub = SUBSTANCES[subIndex];
  var currentMolarMass = customMass != null ? customMass : activeSub.mass;

  // Real-time calculated values
  var grams = (moles * currentMolarMass).toFixed(2);
  var particlesSci = (moles * 6.022).toFixed(3) + " × 10²³";
  var litersSTP = (moles * 22.414).toFixed(2);

  function handleCustomFormulaChange(val) {
    setCustomFormula(val);
    if (!val.trim()) {
      setCustomMass(null);
      return;
    }
    var res = parseChemicalFormula(val);
    if (res && res.totalMass > 0) {
      setCustomMass(res.totalMass);
    } else {
      setCustomMass(null);
    }
  }

  var COMPARISONS = [
    {
      icon: "🍬",
      title: "Marshmallow Planet",
      desc: "1 mole of marshmallows (6.022 × 10²³) would completely blanket the entire surface of planet Earth in a layer 12 miles deep!"
    },
    {
      icon: "💰",
      title: "Avogadro's Money",
      desc: "If you spent $1,000,000 every single second since the Big Bang 13.8 billion years ago, you still would not have spent 1 mole of dollars!"
    },
    {
      icon: "💧",
      title: "One Small Sip of Water",
      desc: "Just 18 mL of water (about 1 tablespoon or single sip) contains exactly 1 mole = 602,200,000,000,000,000,000,000 molecules!"
    },
    {
      icon: "🏖️",
      title: "Grains of Sand on Earth",
      desc: "All the sand on every beach and desert on Earth combined totals only ~7.5 × 10¹⁸ grains. 1 mole of atoms is 80,000x more!"
    },
    {
      icon: "📄",
      title: "Stack of Paper to the Moon",
      desc: "A stack of 6.022 × 10²³ sheets of ordinary paper would reach from Earth to the Moon and back over 80 billion times!"
    }
  ];

  return (
    <div style={{ padding: "10px 14px", maxWidth: 440, margin: "0 auto" }}>
      <div style={{ textAlign: "center", marginBottom: 12 }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "rgba(0,229,255,.12)", padding: "3px 10px", borderRadius: 12, border: "1px solid rgba(0,229,255,.35)", marginBottom: 4 }}>
          <span style={{ fontSize: 13 }}>⚖️</span>
          <span style={{ fontSize: 11, fontWeight: 900, color: "#00e5ff", letterSpacing: 1 }}>MOLE CHEMISTRY • 4-WAY CONVERTER</span>
        </div>
        <h2 style={{ fontSize: 20, fontWeight: 900, color: isLight ? "#111" : "#fff", margin: 0 }}>
          ⚗️ MOLE CHEMISTRY LAB
        </h2>
        <p style={{ fontSize: 11, color: T.textDim, margin: "3px 0 0" }}>
          Understand grams, moles, Avogadro particles, and STP gas volumes with synchronized live calculators.
        </p>
      </div>

      {/* Preset Substance Selector */}
      <div style={{ display: "flex", gap: 4, overflowX: "auto", paddingBottom: 6, marginBottom: 10 }}>
        {SUBSTANCES.map(function(s, idx) {
          var on = subIndex === idx && customMass == null;
          return (
            <button
              key={s.formula}
              onClick={function() { setSubIndex(idx); setCustomMass(null); setCustomFormula(""); playBeep("tick"); }}
              style={{
                flexShrink: 0, padding: "5px 10px", borderRadius: 8, fontSize: 11, fontWeight: 800,
                background: on ? "rgba(0,230,118,.15)" : T.surfaceAlt,
                border: "1.5px solid " + (on ? "#00e676" : T.borderSoft),
                color: on ? "#00e676" : T.textDim, cursor: "pointer", fontFamily: "inherit"
              }}
            >
              <span>{s.icon} </span>
              <span>{s.formula}</span>
            </button>
          );
        })}
      </div>

      {/* Custom Formula Input */}
      <div style={{ marginBottom: 12 }}>
        <input
          value={customFormula}
          onChange={function(e) { handleCustomFormulaChange(e.target.value); }}
          placeholder="Or type any custom formula (e.g. CaCO3, H2SO4)..."
          style={{
            width: "100%", padding: "8px 12px", borderRadius: 8, fontSize: 12, fontWeight: 700,
            border: "1px solid " + (customMass ? "#00e676" : T.headerBorder),
            background: T.surfaceAlt, color: T.text, fontFamily: "inherit", outline: "none", boxSizing: "border-box"
          }}
        />
        {customMass && (
          <div style={{ fontSize: 11, color: "#00e676", marginTop: 3, fontWeight: 700 }}>
            ✓ Molar Mass: {customMass.toFixed(3)} g/mol
          </div>
        )}
      </div>

      {/* Digital Scale & Beaker Visualizer */}
      <div style={{
        background: isLight ? "#ffffff" : "linear-gradient(180deg,#121626,#0d111e)",
        border: "1.5px solid " + (isLight ? "#cfd8dc" : "rgba(0,230,118,.3)"),
        borderRadius: 14, padding: "14px", textAlign: "center", marginBottom: 12,
        boxShadow: "0 6px 18px rgba(0,0,0,.25)"
      }}>
        <div style={{ display: "flex", justifyContent: "space-around", alignItems: "center" }}>
          {/* Animated Flask / Cylinder */}
          <div style={{ position: "relative", width: 70, height: 100 }}>
            <svg width="70" height="100" viewBox="0 0 70 100">
              {/* Beaker Outline */}
              <rect x="10" y="10" width="50" height="82" rx="6" fill="rgba(255,255,255,0.04)" stroke="#40c4ff" strokeWidth="2" />
              {/* Scale tick marks */}
              <line x1="12" y1="30" x2="22" y2="30" stroke="#40c4ff" strokeWidth="1" />
              <line x1="12" y1="50" x2="26" y2="50" stroke="#40c4ff" strokeWidth="1.5" />
              <line x1="12" y1="70" x2="22" y2="70" stroke="#40c4ff" strokeWidth="1" />
              {/* Liquid Level */}
              {moles > 0 && (
                <rect
                  x="12"
                  y={Math.max(12, 90 - Math.min(76, moles * 25))}
                  width="46"
                  height={Math.min(76, moles * 25)}
                  rx="4"
                  fill="#40c4ff"
                  opacity="0.8"
                />
              )}
            </svg>
            <div style={{ fontSize: 11, color: T.textMute, marginTop: -4, whiteSpace: "nowrap" }}>{litersSTP} L (STP)</div>
          </div>

          {/* Digital Scale Display */}
          <div>
            <div style={{ fontSize: 11, color: T.textDim, fontWeight: 800, letterSpacing: 1 }}>DIGITAL LAB BALANCE</div>
            <div data-dark="1" style={{
              background: "#060710", border: "1.5px solid #00e676", borderRadius: 8,
              padding: "8px 16px", marginTop: 4, display: "inline-block"
            }}>
              <span style={{ fontSize: 26, fontWeight: 900, color: "#00e676", fontFamily: "monospace" }}>
                {grams}
              </span>
              <span style={{ fontSize: 14, color: "#00e676", marginLeft: 4, fontWeight: 700 }}>g</span>
            </div>
            <div style={{ fontSize: 11, color: isLight ? "#333" : "#fff", fontWeight: 800, marginTop: 4 }}>
              {activeSub.name} ({customFormula || activeSub.formula})
            </div>
            <div style={{ fontSize: 11, color: T.textDim }}>
              M = {currentMolarMass.toFixed(2)} g/mol
            </div>
          </div>
        </div>
      </div>

      {/* Synchronized 4-Way Mole Wheel Inputs */}
      <div style={{ background: T.surfaceAlt, border: "1px solid " + T.borderSoft, borderRadius: 12, padding: "12px", marginBottom: 14 }}>
        <div style={{ fontSize: 11, fontWeight: 900, color: "#ffd700", marginBottom: 8, textAlign: "center" }}>
          🔄 SYNCHRONIZED STOICHIOMETRY WHEEL
        </div>

        {/* 1. Moles */}
        <div style={{ marginBottom: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, fontWeight: 800, marginBottom: 3 }}>
            <span style={{ color: "#00e676" }}>Amount of Substance (n):</span>
            <span style={{ color: "#00e676" }}>{moles.toFixed(2)} mol</span>
          </div>
          <input
            type="range"
            min="0.1"
            max="5.0"
            step="0.05"
            value={moles}
            onChange={function(e) { setMoles(parseFloat(e.target.value)); }}
            style={{ width: "100%", accentColor: "#00e676" }}
          />
        </div>

        {/* 2. Mass in Grams */}
        <div style={{ marginBottom: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, fontWeight: 800, marginBottom: 3 }}>
            <span style={{ color: "#00e5ff" }}>Mass (m = n × M):</span>
            <span style={{ color: "#00e5ff" }}>{grams} g</span>
          </div>
          <input
            type="range"
            min="1"
            max={Math.max(100, currentMolarMass * 5)}
            step="1"
            value={grams}
            onChange={function(e) { setMoles(parseFloat(e.target.value) / currentMolarMass); }}
            style={{ width: "100%", accentColor: "#00e5ff" }}
          />
        </div>

        {/* 3. Number of Particles */}
        <div style={{ marginBottom: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, fontWeight: 800, marginBottom: 3 }}>
            <span style={{ color: "#ff4081" }}>Particles (N = n × NA):</span>
            <span style={{ color: "#ff4081" }}>{particlesSci}</span>
          </div>
          <div style={{ fontSize: 11, color: T.textDim }}>
            = {(moles * 602200000000000000000000).toExponential(3)} individual atoms/molecules
          </div>
        </div>

        {/* 4. Gas Volume at STP */}
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, fontWeight: 800, marginBottom: 3 }}>
            <span style={{ color: "#ffd700" }}>STP Gas Volume (V = n × 22.4 L):</span>
            <span style={{ color: "#ffd700" }}>{litersSTP} Liters</span>
          </div>
        </div>
      </div>

      {/* Mind-Blowing Comparisons */}
      <div>
        <div style={{ fontSize: 12, fontWeight: 900, color: "#ff4081", marginBottom: 6 }}>
          💡 HOW BIG IS A MOLE? (MIND-BLOWING FACTS)
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {COMPARISONS.map(function(item, idx) {
            return (
              <div key={idx} style={{
                background: T.surfaceAlt, border: "1px solid " + T.borderSoft, borderRadius: 10,
                padding: "8px 10px", display: "flex", alignItems: "flex-start", gap: 8
              }}>
                <span style={{ fontSize: 20 }}>{item.icon}</span>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 800, color: isLight ? "#111" : "#fff" }}>
                    {item.title}
                  </div>
                  <div style={{ fontSize: 11, color: T.textDim, marginTop: 2, lineHeight: 1.35 }}>
                    {item.desc}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ─── TAB 4: PINTEREST TRENDING PROJECTS & CHEMISTRY IDEAS ─── */
function MoleProjectsGallery(props) {
  var T = props.T;
  var isLight = T.isLight;
  var [category, setCategory] = useState("all");
  var [search, setSearch] = useState("");
  var [expandedId, setExpandedId] = useState(null);
  var [bookmarks, setBookmarks] = useState(function() {
    try {
      var s = localStorage.getItem("labcraft_mole_bookmarks");
      return s ? JSON.parse(s) : [];
    } catch(e) { return []; }
  });

  var PROJECTS = [
    {
      id: "p1",
      title: "DIY Stuffed Mole Mascot Craft",
      category: "crafts",
      icon: "🧸",
      tags: ["#stuffed mole", "#mole project", "#chemistry mole"],
      difficulty: "Easy • 45 min",
      summary: "The viral classroom tradition! Sew or hot-glue a cuddly plush mole mascot complete with miniature wire safety goggles and a felt white lab coat.",
      materials: [
        "Fuzzy brown sock or brown felt sheets",
        "Polyester fiberfill / cotton stuffing",
        "Two black buttons or safety eyes",
        "Pink felt for snout & cute belly",
        "Craft wire or pipe cleaners for safety goggles",
        "White scrap cloth for miniature lab coat"
      ],
      steps: [
        "1. Cut the toe of the fuzzy sock or sew two felt pear outlines together, leaving a 2-inch opening at the bottom.",
        "2. Stuff generously with cotton until the mole is plump and cuddly, then sew or hot-glue the opening closed.",
        "3. Glue on the pink felt oval for the snout, add a dark bead/button nose, and attach eyes.",
        "4. Bend silver craft wire into two connected circles to create miniature lab safety goggles, looping around the head.",
        "5. Cut a tiny white felt lab coat and glue it on. Write 'Avogadro 6.022x10²³' on its chest badge!"
      ],
      concept: "Provides a friendly, tactile mascot that demystifies Avogadro's constant and creates an emotional anchor for stoichiometry."
    },
    {
      id: "p2",
      title: "Guaca-Mole & Avogadro's Dip Party",
      category: "edible",
      icon: "🥑",
      tags: ["#chemistry ideas", "#mole chemistry project", "#mole day"],
      difficulty: "Fun & Tasty • 30 min",
      summary: "Celebrate Mole Day with delicious Guaca-Mole! Calculate the moles of citric acid preventing enzymatic browning and enjoy with triangular tortilla chips.",
      materials: [
        "6.02 ripe avocados",
        "2 tablespoons freshly squeezed lime juice (Citric Acid C6H8O7)",
        "1 diced tomato (Lycopene antioxidant)",
        "1/2 teaspoon Table Salt (NaCl - sodium chloride)",
        "Bag of triangular tortilla element chips"
      ],
      steps: [
        "1. Slice open the 6.02 avocados and scoop flesh into a large mixing bowl.",
        "2. Add lime juice immediately: explain to students that citric acid lowers pH to inhibit polyphenol oxidase enzyme, preventing oxygen browning!",
        "3. Mash to desired consistency and stir in diced tomatoes and salt.",
        "4. Serve with tortilla chips cut into periodic table triangles!"
      ],
      concept: "Food stoichiometry, enzyme inhibition by pH adjustment, and Avogadro wordplay celebration."
    },
    {
      id: "p3",
      title: "Holding a Mole in Your Hand (18 mL Challenge)",
      category: "experiments",
      icon: "💧",
      tags: ["#a mole", "#mole project chemistry", "#project chemistry"],
      difficulty: "Quick Lab • 10 min",
      summary: "Physically hold exactly 1.000 mole in the palm of your hand! Measure exactly 18.02 grams of water and count 602 sextillion molecules.",
      materials: [
        "Graduated cylinder (50 mL)",
        "Digital balance (precision 0.01 g)",
        "Beaker of pure water",
        "Blue food coloring (optional)",
        "Eyedropper / pipette"
      ],
      steps: [
        "1. Place the clean dry graduated cylinder on the balance and press Tare / Zero.",
        "2. Carefully pipette water until the balance reads exactly 18.02 grams.",
        "3. Note the meniscus volume: at room temperature, water density is 1.00 g/mL, so 18.02 g = 18.0 mL.",
        "4. Hold the cylinder: you are holding exactly 1.000 mole of water = 6.022 × 10²³ H2O molecules!"
      ],
      concept: "Molar mass conversion: 2 × H (1.008) + 1 × O (15.999) = 18.015 g/mol."
    },
    {
      id: "p4",
      title: "Marshmallow Mole Math & Crystal Lattices",
      category: "crafts",
      icon: "🍡",
      tags: ["#mole day projects", "#chemistry ideas", "#mole project"],
      difficulty: "Hands-On • 25 min",
      summary: "Weigh mini marshmallows to calculate how heavy 1 mole would be, then construct 3D sucrose (C12H22O11) molecular crystal lattices.",
      materials: [
        "Bag of miniature marshmallows",
        "Box of wooden toothpicks",
        "Precision kitchen/lab balance",
        "Calculator"
      ],
      steps: [
        "1. Weigh 20 mini marshmallows and divide by 20 to find the average mass of one marshmallow (~0.45 g).",
        "2. Multiply by Avogadro's constant: 0.45 g × 6.022 × 10²³ = 2.71 × 10²³ grams = 2.71 × 10²⁰ kg!",
        "3. Compare with Earth's mass: a mole of marshmallows weighs more than the Earth's oceans combined!",
        "4. Connect marshmallows with toothpicks to construct diamond and table salt cubic lattices."
      ],
      concept: "Mass spectroscopy concept (counting by weighing) and geometric crystal structure modeling."
    },
    {
      id: "p5",
      title: "Stoichiometric Volcano: Gas Volume Capture",
      category: "experiments",
      icon: "🌋",
      tags: ["#mole project chemistry", "#project chemistry", "#mole chemistry"],
      difficulty: "Intermediate • 35 min",
      summary: "Predict exactly how big a balloon will inflate by calculating the exact moles of CO2 gas generated from baking soda and vinegar.",
      materials: [
        "Baking soda (NaHCO3)",
        "Household vinegar (5% CH3COOH)",
        "Empty 500 mL water bottle",
        "Rubber party balloon",
        "Funnel and balance"
      ],
      steps: [
        "1. Reaction: NaHCO3 + CH3COOH -> CH3COONa + H2O + CO2 (gas).",
        "2. Measure 3.75 g of NaHCO3: moles = 3.75 / 84.01 = 0.0446 mol.",
        "3. Ideal gas law at room temperature (25°C): V = nRT/P ≈ 0.0446 × 24.4 L = 1.09 Liters of CO2 gas.",
        "4. Use funnel to place NaHCO3 inside the deflated balloon, pour 60 mL vinegar into the bottle.",
        "5. Stretch balloon mouth over bottle neck, dump powder in, and watch the balloon inflate to the exact predicted volume!"
      ],
      concept: "Molar ratios (1:1 stoichiometry) and molar gas volume conversion."
    },
    {
      id: "p6",
      title: "Periodic Table Mole Pun Poster & Door Decor",
      category: "posters",
      icon: "🎨",
      tags: ["#mole day projects", "#mole project", "#mole drawing"],
      difficulty: "Creative Art • 60 min",
      summary: "Design an award-winning Mole Day classroom door or poster with clever element puns like 'Iron Mole (Fe)', 'Holy Moley', and 'Rock 'n' Mole'.",
      materials: [
        "Large poster board or banner roll",
        "Color markers, paint pens, glitter",
        "Printed element symbol squares",
        "Mole cartoon cutouts"
      ],
      steps: [
        "1. Choose a central pun theme: 'The Animole Kingdom', 'Mole-y-wood', or 'Rock 'n' Mole'.",
        "2. Draw the mascot in costume (e.g. Iron Mole in an Iron Man metallic suit with 'Fe - 55.85').",
        "3. Emblazon '10/23 • 6:02 AM to 6:02 PM' in bold 3D letters across the top header.",
        "4. Include key conversion formulas: grams / molar mass = moles; moles × 6.022x10²³ = particles."
      ],
      concept: "Visual mnemonic learning, element symbol memorization, and STEM artistic expression."
    },
    {
      id: "p7",
      title: "Mole Day Cake with 6.022x10²³ Sprinkles",
      category: "edible",
      icon: "🎂",
      tags: ["#chemistry ideas", "#mole day", "#mole chemistry project"],
      difficulty: "Delicious • 60 min",
      summary: "Bake a round stoichiometry celebration cake, write the Avogadro constant in neon icing, and calculate what 1 mole of sprinkles would weigh.",
      materials: [
        "Round cake (chocolate or vanilla)",
        "Frosting and decorating piping tubes",
        "Candy rainbow sprinkles",
        "Balance"
      ],
      steps: [
        "1. Bake and frost a round layer cake.",
        "2. Pipe 'HAPPY MOLE DAY 10/23' and '6.022 × 10²³' across the top in glowing green or blue icing.",
        "3. Count and weigh 50 sprinkles: calculate that 1 mole of sprinkles would fill a swimming pool deeper than the ocean!",
        "4. Decorate edges with sprinkles and slice into equal fractional molar wedges!"
      ],
      concept: "Avogadro's hypothesis, macroscopic vs microscopic scaling."
    },
    {
      id: "p8",
      title: "4-Panel Comic: The Underworld of Avogadro",
      category: "posters",
      icon: "📖",
      tags: ["#mole drawing", "#chemistry mole", "#mole project"],
      difficulty: "Artistic • 40 min",
      summary: "Create a comic strip about an underground mole who discovers that digging underground leads right into the quantum world of atoms and electrons.",
      materials: [
        "Drawing paper or comic template",
        "Fine-line ink pens (0.3 mm and 0.5 mm)",
        "Colored pencils or alcohol markers"
      ],
      steps: [
        "1. Panel 1: Avogadro the mole tunneling through soil, wearing his trusty miner safety goggles.",
        "2. Panel 2: He strikes a strange crystalline wall of table salt (NaCl) cubes!",
        "3. Panel 3: He shrinks down and meets sodium and chlorine ions dancing together.",
        "4. Panel 4: He proudly raises a flag: '1 Mole Discovered! 602 Sextillion Friends!'"
      ],
      concept: "Narrative science communication and personification of atomic forces."
    }
  ];

  var filtered = PROJECTS.filter(function(p) {
    var matchCat = category === "all" || p.category === category;
    var matchQuery = true;
    if (search.trim()) {
      var q = search.toLowerCase();
      matchQuery = p.title.toLowerCase().indexOf(q) !== -1 ||
                   p.summary.toLowerCase().indexOf(q) !== -1 ||
                   p.tags.some(function(t) { return t.toLowerCase().indexOf(q) !== -1; });
    }
    return matchCat && matchQuery;
  });

  function toggleBookmark(id) {
    var next = bookmarks.indexOf(id) !== -1
      ? bookmarks.filter(function(b) { return b !== id; })
      : bookmarks.concat(id);
    setBookmarks(next);
    try {
      localStorage.setItem("labcraft_mole_bookmarks", JSON.stringify(next));
    } catch(e) {}
    playBeep("tick");
  }

  return (
    <div style={{ padding: "10px 14px", maxWidth: 440, margin: "0 auto" }}>
      <div style={{ textAlign: "center", marginBottom: 12 }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "rgba(255,64,129,.14)", padding: "3px 10px", borderRadius: 12, border: "1px solid rgba(255,64,129,.35)", marginBottom: 4 }}>
          <span style={{ fontSize: 13 }}>💡</span>
          <span style={{ fontSize: 11, fontWeight: 900, color: "#ff4081", letterSpacing: 1 }}>PINTEREST TRENDING • CHEMISTRY IDEAS</span>
        </div>
        <h2 style={{ fontSize: 20, fontWeight: 900, color: isLight ? "#111" : "#fff", margin: 0 }}>
          💡 MOLE PROJECTS & IDEAS
        </h2>
        <p style={{ fontSize: 11, color: T.textDim, margin: "3px 0 0" }}>
          Explore viral science fair projects, stuffed mole DIY guides, and classroom celebrations!
        </p>
      </div>

      {/* Search Input */}
      <div style={{ marginBottom: 8 }}>
        <input
          value={search}
          onChange={function(e) { setSearch(e.target.value); }}
          placeholder="Search chemistry ideas, stuffed mole, mole day..."
          style={{
            width: "100%", padding: "8px 12px", borderRadius: 8, fontSize: 12, fontWeight: 700,
            border: "1px solid " + T.headerBorder, background: T.surfaceAlt, color: T.text,
            fontFamily: "inherit", outline: "none", boxSizing: "border-box"
          }}
        />
      </div>

      {/* Category Filter Pills */}
      <div style={{ display: "flex", gap: 4, overflowX: "auto", paddingBottom: 6, marginBottom: 10 }}>
        {[
          ["all", "All Ideas (" + PROJECTS.length + ")"],
          ["crafts", "🧸 Stuffed Moles"],
          ["edible", "🥑 Edible Chemistry"],
          ["experiments", "⚗️ Lab Experiments"],
          ["posters", "🎨 Art & Posters"]
        ].map(function(c) {
          var on = category === c[0];
          return (
            <button
              key={c[0]}
              onClick={function() { setCategory(c[0]); playBeep("tick"); }}
              style={{
                flexShrink: 0, padding: "5px 10px", borderRadius: 8, fontSize: 11, fontWeight: 800,
                background: on ? "rgba(255,64,129,.15)" : T.surfaceAlt,
                border: "1.5px solid " + (on ? "#ff4081" : T.borderSoft),
                color: on ? "#ff4081" : T.textDim, cursor: "pointer", fontFamily: "inherit"
              }}
            >
              {c[1]}
            </button>
          );
        })}
      </div>

      {/* Project Cards List */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {filtered.map(function(item) {
          var isExpanded = expandedId === item.id;
          var isBookmarked = bookmarks.indexOf(item.id) !== -1;
          return (
            <div
              key={item.id}
              style={{
                background: isLight ? "#ffffff" : "linear-gradient(180deg,#121626,#0e111d)",
                border: "1.5px solid " + (isExpanded ? "#00e676" : (isLight ? "#cfd8dc" : T.borderSoft)),
                borderRadius: 12, padding: "10px 12px",
                boxShadow: "0 4px 12px rgba(0,0,0,.15)",
                transition: "transform .2s ease, opacity .2s ease, background-color .2s ease, border-color .2s ease"
              }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                <span style={{ fontSize: 24, flexShrink: 0, marginTop: 2 }}>{item.icon}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: 13, fontWeight: 900, color: isLight ? "#111" : "#fff" }}>
                      {item.title}
                    </span>
                    <button
                      onClick={function(e) { e.stopPropagation(); toggleBookmark(item.id); }}
                      title="Pin to Favorites"
                      style={{ background: "transparent", border: "none", fontSize: 16, cursor: "pointer", padding: "0 4px" }}
                    >
                      {isBookmarked ? "⭐" : "☆"}
                    </button>
                  </div>
                  <div style={{ fontSize: 11, color: "#ff4081", fontWeight: 700, marginTop: 2 }}>
                    ⏱️ {item.difficulty}
                  </div>
                  <div style={{ fontSize: 11, color: T.textDim, marginTop: 4, lineHeight: 1.35 }}>
                    {item.summary}
                  </div>
                  {/* Tag Badges */}
                  <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 6 }}>
                    {item.tags.map(function(t) {
                      return (
                        <span key={t} style={{
                          fontSize: 11, padding: "1px 6px", borderRadius: 4,
                          background: "rgba(0,230,118,.1)", color: "#00e676",
                          border: "1px solid rgba(0,230,118,.25)", fontWeight: 700
                        }}>
                          {t}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* View / Hide Details Button */}
              <div style={{ marginTop: 8, display: "flex", justifyContent: "flex-end" }}>
                <button
                  onClick={function() { setExpandedId(isExpanded ? null : item.id); playBeep("tick"); }}
                  style={{
                    padding: "4px 10px", borderRadius: 6, fontSize: 11, fontWeight: 800,
                    background: isExpanded ? "rgba(0,230,118,.15)" : T.surfaceAlt,
                    border: "1px solid " + (isExpanded ? "#00e676" : T.borderSoft),
                    color: isExpanded ? "#00e676" : T.textDim, cursor: "pointer"
                  }}
                >
                  {isExpanded ? "▲ Collapse Project" : "▼ Full Instructions & Materials"}
                </button>
              </div>

              {/* Expanded Detail Drawer */}
              {isExpanded && (
                <div style={{
                  marginTop: 10, paddingTop: 10, borderTop: "1px dashed " + T.borderSoft,
                  animation: "fadeUp .3s ease-out"
                }}>
                  {/* Materials */}
                  <div style={{ marginBottom: 8 }}>
                    <div style={{ fontSize: 11, fontWeight: 900, color: "#ffd700", marginBottom: 4 }}>
                      📦 MATERIALS NEEDED:
                    </div>
                    <ul style={{ paddingLeft: 18, margin: 0, fontSize: 11, color: T.text, lineHeight: 1.4 }}>
                      {item.materials.map(function(m, idx) {
                        return <li key={idx}>{m}</li>;
                      })}
                    </ul>
                  </div>

                  {/* Step by step */}
                  <div style={{ marginBottom: 8 }}>
                    <div style={{ fontSize: 11, fontWeight: 900, color: "#00e5ff", marginBottom: 4 }}>
                      📋 STEP-BY-STEP INSTRUCTIONS:
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                      {item.steps.map(function(st, idx) {
                        return (
                          <div key={idx} style={{ fontSize: 11, color: T.textDim, lineHeight: 1.35 }}>
                            {st}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Chemistry takeaway */}
                  <div style={{ background: "rgba(0,230,118,.08)", border: "1px solid rgba(0,230,118,.25)", borderRadius: 8, padding: "6px 10px" }}>
                    <div style={{ fontSize: 11, fontWeight: 900, color: "#00e676" }}>🔬 CHEMISTRY LEARNING CONCEPT:</div>
                    <div style={{ fontSize: 11, color: T.text, marginTop: 2 }}>{item.concept}</div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ─── TAB 5: MOLE DAY PARTY & COUNTDOWN ─── */
function MoleDayPartyView(props) {
  var T = props.T;
  var isLight = T.isLight;
  var [timeLeft, setTimeLeft] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  var [celebrated, setCelebrated] = useState(function() {
    try { return !!localStorage.getItem("labcraft_mole_celebrated"); } catch(e) { return false; }
  });

  useEffect(function() {
    function calcTime() {
      var now = new Date();
      var year = now.getFullYear();
      var target = new Date(year, 9, 23, 6, 2, 0); // Oct is month index 9
      if (now.getTime() > target.getTime()) {
        target = new Date(year + 1, 9, 23, 6, 2, 0);
      }
      var diff = Math.max(0, target.getTime() - now.getTime());
      var d = Math.floor(diff / (1000 * 60 * 60 * 24));
      var h = Math.floor((diff / (1000 * 60 * 60)) % 24);
      var m = Math.floor((diff / (1000 * 60)) % 60);
      var s = Math.floor((diff / 1000) % 60);
      setTimeLeft({ days: d, hours: h, minutes: m, seconds: s });
    }
    calcTime();
    var timer = setInterval(calcTime, 1000);
    return function() { clearInterval(timer); };
  }, []);

  function handleCelebrate() {
    playBeep("mole_celebrate");
    triggerConfettiBurst();
    setCelebrated(true);
    try {
      localStorage.setItem("labcraft_mole_celebrated", "true");
    } catch(e) {}
    setTimeout(function() {
      maybeShowInterstitial(true);
    }, 700);
  }

  return (
    <div style={{ padding: "10px 14px", maxWidth: 440, margin: "0 auto", textAlign: "center" }}>
      <div style={{ marginBottom: 12 }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "rgba(255,215,0,.14)", padding: "3px 10px", borderRadius: 12, border: "1px solid rgba(255,215,0,.35)", marginBottom: 4 }}>
          <span style={{ fontSize: 13 }}>🎉</span>
          <span style={{ fontSize: 11, fontWeight: 900, color: "#ffd700", letterSpacing: 1 }}>OCTOBER 23 • 6:02 AM TO 6:02 PM</span>
        </div>
        <h2 style={{ fontSize: 22, fontWeight: 900, color: isLight ? "#111" : "#fff", margin: 0 }}>
          🎉 MOLE DAY CELEBRATION
        </h2>
        <p style={{ fontSize: 11, color: T.textDim, margin: "3px 0 0" }}>
          Commemorating Avogadro's Number 6.022 × 10²³ — the heart of chemistry!
        </p>
      </div>

      {/* Countdown Card */}
      <div style={{
        background: isLight ? "#ffffff" : "linear-gradient(180deg,#121626,#0d111e)",
        border: "1.5px solid " + (isLight ? "#cfd8dc" : "rgba(255,215,0,.3)"),
        borderRadius: 16, padding: "16px", marginBottom: 14,
        boxShadow: "0 8px 24px rgba(0,0,0,.25)"
      }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: "#ffd700", letterSpacing: 1, marginBottom: 8 }}>
          ⏳ COUNTDOWN TO NEXT MOLE DAY (OCT 23)
        </div>
        <div style={{ display: "flex", justifyContent: "center", gap: 8 }}>
          {[
            { label: "DAYS", val: timeLeft.days },
            { label: "HRS", val: timeLeft.hours },
            { label: "MIN", val: timeLeft.minutes },
            { label: "SEC", val: timeLeft.seconds }
          ].map(function(box) {
            return (
              <div data-dark="1" key={box.label} style={{
                background: "#060710", border: "1px solid #ffd700", borderRadius: 8,
                padding: "8px 10px", minWidth: 54
              }}>
                <div style={{ fontSize: 22, fontWeight: 900, color: "#ffd700", fontFamily: "monospace" }}>
                  {box.val < 10 ? "0" + box.val : box.val}
                </div>
                <div style={{ fontSize: 11, color: T.textMute, fontWeight: 700, marginTop: 2 }}>{box.label}</div>
              </div>
            );
          })}
        </div>

        {/* Big Celebrate Button */}
        <button
          onClick={handleCelebrate}
          style={{
            marginTop: 16, width: "100%", padding: "14px 20px", borderRadius: 12,
            background: "linear-gradient(135deg,#ffd700,#ff9100)", border: "none",
            color: "#000", fontWeight: 900, fontSize: 15, cursor: "pointer",
            fontFamily: "inherit", animation: "glow 2s infinite"
          }}
        >
          🎉 CELEBRATE MOLE DAY NOW! 🎊
        </button>
      </div>

      {/* Official Certificate / VIP Card */}
      {celebrated && (
        <div style={{
          background: "linear-gradient(135deg,rgba(0,230,118,.12),rgba(255,215,0,.12))",
          border: "2px solid #ffd700", borderRadius: 14, padding: "14px",
          marginBottom: 14, animation: "popIn .4s ease-out"
        }}>
          <div style={{ fontSize: 32 }}>🏆</div>
          <div style={{ fontSize: 16, fontWeight: 900, color: "#ffd700", marginTop: 4 }}>
            OFFICIAL MOLE DAY DIPLOMA
          </div>
          <div style={{ fontSize: 12, color: T.text, marginTop: 2 }}>
            Awarded to a Certified Chemistry Explorer
          </div>
          <div style={{ fontSize: 11, color: T.textDim, marginTop: 4 }}>
            "In recognition of honoring 6.022 × 10²³ particles and promoting creative science education!"
          </div>
        </div>
      )}

      {/* Lore & Story of Mole Day */}
      <div style={{ background: T.surfaceAlt, border: "1px solid " + T.borderSoft, borderRadius: 12, padding: "12px", textAlign: "left" }}>
        <div style={{ fontSize: 12, fontWeight: 900, color: "#00e676", marginBottom: 6 }}>
          📖 THE STORY OF MOLE DAY
        </div>
        <p style={{ fontSize: 11, color: T.textDim, lineHeight: 1.4, margin: "0 0 6px" }}>
          Mole Day was founded on May 15, 1991, by <strong>Maurice Oehler</strong>, a high school chemistry teacher from Prairie du Chien, Wisconsin.
        </p>
        <p style={{ fontSize: 11, color: T.textDim, lineHeight: 1.4, margin: "0 0 6px" }}>
          Celebrated from <strong>6:02 AM to 6:02 PM on October 23 (10/23)</strong>, it turns Avogadro's number (6.02 × 10²³) into an international celebration of curiosity, stuffed animals, and science fun.
        </p>
        <div style={{ fontSize: 11, fontWeight: 800, color: "#ff4081", marginTop: 4 }}>
          HISTORICAL THEMES: "Mole-y-wood", "Molar Express", "Rock 'n' Mole", "Animole Kingdom", "Avogadro's Number 1 Hit"!
        </div>
      </div>
    </div>
  );
}

/* ─── MASTER MOLE HUB WRAPPER VIEW ─── */
function MoleHubView(props) {
  var T = props.T;
  var [subTab, setSubTab] = useState("maker");

  var KEYWORDS = [
    { label: "stuffed mole", tab: "maker" },
    { label: "mole drawing", tab: "drawing" },
    { label: "mole chemistry", tab: "calc" },
    { label: "chemistry ideas", tab: "ideas" },
    { label: "mole day", tab: "party" },
    { label: "chemistry mole", tab: "maker" },
    { label: "a mole", tab: "calc" },
    { label: "mole chemistry project", tab: "ideas" },
    { label: "mole project", tab: "ideas" },
    { label: "project chemistry", tab: "calc" },
    { label: "mole project chemistry", tab: "calc" },
    { label: "mole day projects", tab: "ideas" }
  ];

  var SUB_TABS = [
    { id: "maker", label: "🧸 Stuffed Mole", color: "#ff4081" },
    { id: "drawing", label: "✏️ Drawing", color: "#00e676" },
    { id: "calc", label: "⚖️ Mole Lab", color: "#00e5ff" },
    { id: "ideas", label: "💡 Projects", color: "#ffd700" },
    { id: "party", label: "🎉 Mole Day", color: "#ff9100" }
  ];

  return (
    <div>
      {/* Quick Pinterest Trending Keyword Pill Bar */}
      <div style={{
        background: T.isLight ? "rgba(0,0,0,0.03)" : "rgba(255,255,255,0.02)",
        borderBottom: "1px solid " + T.borderSoft,
        padding: "6px 10px", display: "flex", gap: 5, overflowX: "auto", whiteSpace: "nowrap"
      }}>
        <span style={{ fontSize: 11, fontWeight: 900, color: "#ff4081", alignSelf: "center" }}>
          📌 TRENDS:
        </span>
        {KEYWORDS.map(function(k, idx) {
          return (
            <button
              key={idx}
              onClick={function() { setSubTab(k.tab); playBeep("tick"); }}
              style={{
                padding: "2px 8px", borderRadius: 12, fontSize: 11, fontWeight: 700,
                background: subTab === k.tab ? "rgba(255,64,129,.18)" : T.surfaceAlt,
                border: "1px solid " + (subTab === k.tab ? "#ff4081" : T.borderSoft),
                color: subTab === k.tab ? "#ff4081" : T.textDim,
                cursor: "pointer", fontFamily: "inherit"
              }}
            >
              #{k.label}
            </button>
          );
        })}
      </div>

      {/* Sub-tab Switcher */}
      <div style={{ display: "flex", gap: 4, padding: "8px 10px 0", overflowX: "auto" }}>
        {SUB_TABS.map(function(t) {
          var on = subTab === t.id;
          return (
            <button
              key={t.id}
              onClick={function() { setSubTab(t.id); playBeep("tick"); }}
              style={{
                flex: "1 0 auto", padding: "7px 10px", borderRadius: 12, fontSize: 11, fontWeight: 800,
                cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap",
                background: on ? (t.color + "22") : T.surfaceAlt,
                border: "1.5px solid " + (on ? t.color : T.borderSoft),
                color: on ? t.color : T.textDim,
                boxShadow: on ? ("0 0 8px " + t.color + "33") : "none"
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Sub-tab views */}
      {subTab === "maker" && <StuffedMoleStudio T={T} />}
      {subTab === "drawing" && <MoleDrawingStudio T={T} />}
      {subTab === "calc" && <MoleChemistryLab T={T} />}
      {subTab === "ideas" && <MoleProjectsGallery T={T} />}
      {subTab === "party" && <MoleDayPartyView T={T} />}
    </div>
  );
}


function CalcAndToolsView(props) {
  var T = props.T;
  var [toolMode, setToolMode] = useState(props.initialTool || "flame");
  useEffect(function() {
    if (props.initialTool) setToolMode(props.initialTool);
  }, [props.initialTool]);

  return (
    <div>
      <div style={{ display:"flex",gap:4,padding:"8px 10px 0",overflowX:"auto" }}>
        {[
          ["flame", "🔥 Flame", "#ff9100"],
          ["titration", "💧 Titration", "#00e5ff"],
          ["balancer", "🔄 Balancer", "#40c4ff"],
          ["molar", "⚖️ Molar", "#00e676"],
          ["mole", "🐹 Mole Day", "#ff4081"]
        ].map(function(t) {
          var on = toolMode === t[0];
          return (
            <button
              key={t[0]}
              onClick={function(){setToolMode(t[0]);playBeep("tick");}}
              style={{
                flex:"1 0 auto",padding:"7px 10px",borderRadius:12,fontSize:11,fontWeight:800,
                cursor:"pointer",fontFamily:"inherit",whiteSpace:"nowrap",
                background:on ? (t[2]+"22") : T.surfaceAlt,
                border:"1.5px solid "+(on ? t[2] : T.borderSoft),
                color:on ? t[2] : T.textDim,
                boxShadow:on ? ("0 0 8px "+t[2]+"33") : "none"
              }}
            >
              {t[1]}
            </button>
          );
        })}
      </div>
      {toolMode === "flame" && <FlameTestView T={T} awardXP={props.awardXP} activeMission={props.activeMission} completeMission={props.completeMission} markDailyBonusDone={props.markDailyBonusDone} />}
      {toolMode === "titration" && <TitrationView T={T} awardXP={props.awardXP} activeMission={props.activeMission} completeMission={props.completeMission} markDailyBonusDone={props.markDailyBonusDone} />}
      {toolMode === "balancer" && <EquationBalancerView T={T}/>}
      {toolMode === "molar" && <MolarMassCalc T={T}/>}
      {toolMode === "mole" && <MoleHubView T={T}/>}
    </div>
  );
}

/* ═══ CHEMISTRY QUIZ COMPONENT ═══ */
const QUIZ_QUESTIONS = [
  { q:"What is the chemical formula of Table Salt?", opts:["NaCl","KCl","CaCl2","NaOH"], a:0, exp:"Table salt is Sodium Chloride (NaCl)." },
  { q:"What color does phenolphthalein turn in alkaline/basic solutions (pH > 8)?", opts:["Colorless","Vibrant Pink / Magenta","Blue","Yellow"], a:1, exp:"Phenolphthalein is colorless in acid and turns vibrant pink in base." },
  { q:"Which gas is released when Zinc metal reacts with Hydrochloric Acid?", opts:["Oxygen (O2)","Carbon Dioxide (CO2)","Hydrogen (H2)","Chlorine (Cl2)"], a:2, exp:"Active metals displace H+ ions from acid to produce Hydrogen gas (H2)." },
  { q:"Which element has the highest electronegativity on the Pauling scale?", opts:["Oxygen (O)","Fluorine (F)","Chlorine (Cl)","Helium (He)"], a:1, exp:"Fluorine is the most electronegative element with a value of 3.98." },
  { q:"What type of reaction absorbs heat from surroundings and turns ice cold?", opts:["Exothermic","Endothermic","Combustion","Neutralization"], a:1, exp:"Endothermic reactions take in thermal energy, causing the temperature to drop." },
  { q:"What substance acts as a catalyst in Elephant Toothpaste (H2O2 decomposition)?", opts:["Manganese Dioxide (MnO2)","Sodium Chloride","Copper Wire","Sulfuric Acid"], a:0, exp:"MnO2 catalyzes the rapid decomposition of hydrogen peroxide into H2O and O2 gas." },
  { q:"What is the chemical formula for Chalk, Marble, and Limestone?", opts:["CaSO4","CaCO3","CaO","Ca(OH)2"], a:1, exp:"Chalk, limestone, and marble are all natural forms of Calcium Carbonate (CaCO3)." },
  { q:"Which alkali metal is stored in mineral oil and burns in water with a violet flame?", opts:["Sodium (Na)","Potassium (K)","Lithium (Li)","Calcium (Ca)"], a:1, exp:"Potassium (K) reacts violently with water and ignites with a characteristic lilac flame." },
  { q:"What happens when blue litmus paper is dipped into an acidic solution?", opts:["Turns Red","Turns Green","Stays Blue","Turns White"], a:0, exp:"Acids turn blue litmus red; bases turn red litmus blue." },
  { q:"What is formed when CO2 is bubbled through Limewater (Ca(OH)2)?", opts:["Yellow precipitate","White milky precipitate (CaCO3)","Brown toxic gas","Black soot"], a:1, exp:"CO2 reacts with calcium hydroxide to precipitate milky white calcium carbonate (CaCO3)." },
  { q:"Which transition metal is liquid at room temperature (25°C)?", opts:["Gallium (Ga)","Mercury (Hg)","Bromine (Br)","Lead (Pb)"], a:1, exp:"Mercury is the only metallic element that is liquid at standard room temperature." },
  { q:"What forms when Ammonia vapors (NH3) meet Hydrochloric acid fumes (HCl)?", opts:["Dense white smoke of NH4Cl","Green chlorine gas","Water vapor only","Liquid mercury"], a:0, exp:"Gaseous NH3 and HCl react in the air to produce a dense white smoke of NH4Cl crystals." },
  { q:"What is the pH of neutral pure water at 25°C?", opts:["0","7.0","14.0","4.5"], a:1, exp:"On the pH scale from 0 to 14, 7.0 is neutral." },
  { q:"Which gas makes a squeaky 'pop' sound when tested with a burning splint?", opts:["Oxygen (O2)","Carbon Dioxide (CO2)","Hydrogen (H2)","Nitrogen (N2)"], a:2, exp:"The squeaky pop test is the definitive laboratory test for flammable Hydrogen gas." },
  { q:"What is the golden-yellow precipitate formed in the 'Golden Rain' experiment?", opts:["Lead Iodide (PbI2)","Copper Oxide (CuO)","Silver Chloride (AgCl)","Barium Sulfate"], a:0, exp:"Pb(NO3)2 + 2KI produces brilliant golden-yellow lead iodide (PbI2) precipitate." },
];

const QUIZ_LENGTH = 10;

function pickQuizQuestions() {
  var pool = QUIZ_QUESTIONS.slice();
  for (var i = pool.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
  }
  return pool.slice(0, QUIZ_LENGTH);
}

function QuizView(props) {
  var T = props.T;
  var [questions, setQuestions] = useState(pickQuizQuestions);
  var [qIndex, setQIndex] = useState(0);
  var [selected, setSelected] = useState(null);
  var [score, setScore] = useState(0);
  var [streak, setStreak] = useState(0);
  var [finished, setFinished] = useState(false);

  var currentQ = questions[qIndex];

  function handleSelect(i) {
    if (selected !== null) return;
    setSelected(i);
    var correct = i === currentQ.a;
    if (correct) {
      setScore(function(s){return s+1});
      setStreak(function(st){return st+1});
      playBeep("achievement");
    } else {
      setStreak(0);
      playBeep("explode");
    }
  }

  function handleNext() {
    if (qIndex === 1) {
      preloadInterstitial();
    }
    if (qIndex + 1 < 10) {
      setQIndex(qIndex + 1);
      setSelected(null);
      playBeep("tick");
    } else {
      setFinished(true);
      if (props.awardXP) {
        // XP once per day, so replaying cannot farm it
        props.awardXP(30 + score * 5, "quiz:" + getTodayDateKey(), "Quiz Complete (" + score + "/10)");
      }
      if (props.markDailyBonusDone && getDailyBonusMission().id === "daily_quiz") {
        props.markDailyBonusDone();
      }
      maybeShowInterstitial(true);
    }
  }

  function restartQuiz() {
    setQuestions(pickQuizQuestions());
    setQIndex(0);
    setSelected(null);
    setScore(0);
    setStreak(0);
    setFinished(false);
    playBeep("tick");
  }

  if (finished) {
    return (
      <div style={{ padding:20,maxWidth:380,margin:"0 auto",textAlign:"center" }}>
        <div style={{ fontSize:54,marginBottom:8 }}>{score >= 8 ? "🏆" : score >= 5 ? "🎓" : "🧪"}</div>
        <h2 style={{ fontSize:22,fontWeight:900,color:"#00e676" }}>QUIZ COMPLETE!</h2>
        <div style={{ fontSize:36,fontWeight:900,color:T.text,margin:"12px 0" }}>{score} / 10</div>
        <p style={{ fontSize:13,color:T.textDim,marginBottom:20 }}>
          {score === 10 ? "Flawless! True Chemistry Grand Master!" : score >= 7 ? "Great job! Strong lab knowledge!" : "Keep practicing and experimenting in the lab!"}
        </p>
        <button onClick={restartQuiz} style={{ width:"100%",padding:"12px",borderRadius:10,background:"linear-gradient(135deg,#00e676,#00b248)",border:"none",color:"#000",fontSize:15,fontWeight:900,cursor:"pointer",fontFamily:"inherit" }}>PLAY AGAIN</button>
      </div>
    );
  }

  return (
    <div style={{ padding:14,maxWidth:420,margin:"0 auto" }}>
      <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12 }}>
        <div style={{ fontSize:12,color:T.textDim,fontWeight:700 }}>QUESTION {qIndex+1} / 10</div>
        <div style={{ display:"flex",gap:10 }}>
          <span style={{ fontSize:12,color:"#ffd700",fontWeight:800 }}>⚡ Streak: {streak}</span>
          <span style={{ fontSize:12,color:"#00e676",fontWeight:800 }}>Score: {score}</span>
        </div>
      </div>

      <div style={{ height:5,borderRadius:3,background:T.surfaceAlt,marginBottom:16,overflow:"hidden" }}>
        <div style={{ height:"100%",background:"linear-gradient(90deg,#00e676,#40c4ff)",width:((qIndex+1)/10*100)+"%" }}/>
      </div>

      <div style={{ background:T.surfaceAlt,border:"1px solid "+T.headerBorder,borderRadius:12,padding:16,marginBottom:14 }}>
        <h3 style={{ fontSize:15,color:T.text,lineHeight:1.4,fontWeight:700 }}>{currentQ.q}</h3>
      </div>

      <div style={{ display:"flex",flexDirection:"column",gap:8,marginBottom:14 }}>
        {currentQ.opts.map(function(opt, idx) {
          var isChosen = selected === idx;
          var isAnswer = idx === currentQ.a;
          var bg = T.surfaceAlt;
          var brd = T.borderSoft;
          var txt = T.text;

          if (selected !== null) {
            if (isAnswer) {
              bg = "rgba(0,230,118,.15)";
              brd = "#00e676";
              txt = "#00e676";
            } else if (isChosen && !isAnswer) {
              bg = "rgba(255,80,80,.15)";
              brd = "#ef5350";
              txt = "#ef5350";
            }
          }

          return (
            <button
              key={idx}
              onClick={function(){handleSelect(idx)}}
              disabled={selected !== null}
              style={{
                padding:"12px 14px",borderRadius:10,background:bg,border:"1.5px solid "+brd,color:txt,
                fontSize:13,fontWeight:700,textAlign:"left",cursor:selected===null?"pointer":"default",
                fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"space-between"
              }}
            >
              <span>{opt}</span>
              {selected !== null && isAnswer && <span>✓</span>}
              {selected !== null && isChosen && !isAnswer && <span>✗</span>}
            </button>
          );
        })}
      </div>

      {selected !== null && (
        <div style={{ background:"rgba(64,196,255,.08)",border:"1px solid rgba(64,196,255,.25)",borderRadius:10,padding:12,marginBottom:14 }}>
          <div style={{ fontSize:11,fontWeight:800,color:"#40c4ff",marginBottom:3 }}>EXPLANATION</div>
          <div style={{ fontSize:12,color:T.text,lineHeight:1.4 }}>{currentQ.exp}</div>
        </div>
      )}

      {selected !== null && (
        <button onClick={handleNext} style={{ width:"100%",padding:12,borderRadius:10,background:"linear-gradient(135deg,#00e676,#00b248)",border:"none",color:"#000",fontSize:14,fontWeight:900,cursor:"pointer",fontFamily:"inherit" }}>
          {qIndex + 1 < 10 ? "NEXT QUESTION →" : "SEE FINAL RESULTS"}
        </button>
      )}
    </div>
  );
}


/* ═══════════════════════════════════════════════════════════════════════
   CHEMLE: DAILY MYSTERY ELEMENT PUZZLE + WHATSAPP EMOJI SHARE CARD
   Viral "Wordle for Chemistry" with Progressive Hints & Practice Mode
   ═══════════════════════════════════════════════════════════════════════ */

function getElementBlock(el) {
  if (!el) return "s-block";
  if (el.n === 2 || el.col <= 2) return "s-block";
  if (el.col >= 13 && el.n !== 2) return "p-block";
  if (el.col >= 3 && el.col <= 12 && !(el.row === 6 && el.col === 3) && !(el.row === 7 && el.col === 3)) return "d-block";
  return "f-block";
}

function getElementState(el) {
  if (!el) return "Solid";
  var gases = [1, 2, 7, 8, 9, 10, 17, 18, 36, 54, 86, 118];
  var liquids = [35, 80]; // Br, Hg
  if (gases.indexOf(el.n) !== -1) return "Gas";
  if (liquids.indexOf(el.n) !== -1) return "Liquid";
  return "Solid";
}

function getChemleDayNumber() {
  var epoch = Date.UTC(2025, 0, 1);
  var now = new Date();
  var todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.max(1, Math.floor((todayUtc - epoch) / 86400000));
}

function loadChemleStats() {
  var stats = { played: 0, won: 0, currentStreak: 0, maxStreak: 0, dist: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 } };
  try {
    var saved = JSON.parse(localStorage.getItem("labcraft_chemle_stats") || "null");
    if (saved && typeof saved === "object") stats = Object.assign(stats, saved);
  } catch (e) {}
  var today = getChemleDayNumber();
  if (typeof stats.lastWonDay !== "number") {
    // Saves from before lastWonDay existed: recover it from the stored daily guesses
    stats.lastWonDay = 0;
    [today, today - 1].some(function(day) {
      try {
        var target = getDailyChemleElement(day);
        var won = JSON.parse(localStorage.getItem("labcraft_chemle_day_" + day) || "[]").some(function(g) { return g.n === target.n; });
        if (won) stats.lastWonDay = day;
        return won;
      } catch (e) { return false; }
    });
  }
  if (stats.lastWonDay < today - 1) stats.currentStreak = 0;
  return stats;
}

function getDailyChemleElement(dayNum) {
  // Elements 1..92 (clean, well-known elements for fair and exciting daily puzzle)
  var candidates = EL.filter(function(e) { return e.n <= 92; });
  var hash = (dayNum * 9301 + 49297) % 233280;
  var idx = hash % candidates.length;
  return candidates[idx];
}

function generateChemleShareCard(dayNum, guesses, target, streak, isWon, isPractice) {
  var header = isPractice
    ? "🧪 LabCraft CHEMLE (Practice) " + (isWon ? guesses.length + "/6 🎯" : "X/6 💥")
    : "🧪 LabCraft CHEMLE #" + dayNum + " " + (isWon ? guesses.length + "/6 🎯" : "X/6 💥");

  var rows = guesses.map(function(g, i) {
    var line = "";
    // 1. Atomic Number Z
    if (g.n === target.n) line += "🟩";
    else if (Math.abs(g.n - target.n) <= 5) line += "🟨";
    else line += (g.n < target.n ? "⬆️" : "⬇️");

    // 2. Row (Period)
    if (g.row === target.row) line += "🟩";
    else if (Math.abs(g.row - target.row) <= 1) line += "🟨";
    else line += (g.row < target.row ? "⬆️" : "⬇️");

    // 3. Col (Group)
    if (g.col === target.col) line += "🟩";
    else if (Math.abs(g.col - target.col) <= 2) line += "🟨";
    else line += (g.col < target.col ? "⬆️" : "⬇️");

    // 4. Block
    line += (getElementBlock(g) === getElementBlock(target) ? "🟩" : "⬛");

    // 5. Category
    if (g.cat === target.cat) line += "🟩";
    else {
      var isGMetal = g.cat.indexOf("Metal") !== -1;
      var isTMetal = target.cat.indexOf("Metal") !== -1;
      line += (isGMetal === isTMetal ? "🟨" : "⬛");
    }

    return (i + 1) + "⃣ " + line;
  }).join("\n");

  var footer = (streak > 0 ? "\n🔥 Daily Streak: " + streak + " Day" + (streak === 1 ? "" : "s") : "") +
    "\nCan you crack today's Mystery Element? 🧪" +
    "\nPlay free in LabCraft: https://play.google.com/store/apps/details?id=com.royals.labcraft";

  return header + "\n\n" + rows + "\n" + footer;
}


/* ═══════════════════════════════════════════════════════════════════════
   MEGA FX STUDIO COMPONENT: VIRAL HIGH-SENSORY CHEMISTRY SIMULATOR
   1. Elephant Toothpaste (Towering Foam Volcano)
   2. Luminol Chemiluminescence (CSI Dark Room Neon Blue Glow)
   3. Thermite Reaction (2500°C Molten Iron & Pyrotechnic Sparks)
   4. Alkali Metal Water Bomb (Sodium & Potassium Explosive Blast)
   ═══════════════════════════════════════════════════════════════════════ */

function MegaFXStudioModal(props) {
  var T = props.T || themeStyles("dark");
  var onClose = props.onClose;

  var [fxTab, setFxTab] = useState("elephant"); // elephant, luminol, thermite, alkali

  // Elephant Toothpaste State
  var [peroxideConc, setPeroxideConc] = useState(30); // 3, 12, 30
  var [foamColor, setFoamColor] = useState("#00e5ff");
  var [hasSoap, setHasSoap] = useState(true);
  var [catalyst, setCatalyst] = useState("ki"); // ki, mno2
  var [isFoaming, setIsFoaming] = useState(false);
  var [foamHeight, setFoamHeight] = useState(0);
  var [foamTemp, setFoamTemp] = useState(25);

  // Luminol State
  var [isDarkRoom, setIsDarkRoom] = useState(true);
  var [isGlowActive, setIsGlowActive] = useState(false);
  var [luminolCatalyst, setLuminolCatalyst] = useState("blood"); // blood, bleach, kmno4
  var [glowIntensity, setGlowIntensity] = useState(1);

  // Thermite State
  var [isThermiteIgnited, setIsThermiteIgnited] = useState(false);

  // Alkali State
  var [alkaliMetal, setAlkaliMetal] = useState("k"); // na, k, cs
  var [isAlkaliExploded, setIsAlkaliExploded] = useState(false);

  var [toast, setToast] = useState(null);
  var toastTimer = useRef(null);

  function triggerToast(msg) {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(function(){ setToast(null); }, 2500);
  }

  // Trigger Elephant Toothpaste
  function triggerElephantToothpaste() {
    if (isFoaming) return;
    setIsFoaming(true);
    setFoamHeight(0);
    setFoamTemp(25);
    playFoamEruption();
    triggerHaptic("explode");

    var duration = 3000;
    var start = Date.now();
    var timer = setInterval(function() {
      var elapsed = Date.now() - start;
      var p = Math.min(1, elapsed / duration);
      setFoamHeight(Math.sin(p * Math.PI * 0.5) * 160 * (peroxideConc / 30) * (hasSoap ? 1 : 0.35));
      setFoamTemp(Math.round(25 + p * (peroxideConc === 30 ? 68 : peroxideConc === 12 ? 38 : 15)));
      if (elapsed >= duration) {
        clearInterval(timer);
        setTimeout(function(){ setIsFoaming(false); maybeShowInterstitial(false); }, 1500);
      }
    }, 40);
  }

  // Trigger Luminol Glow
  function triggerLuminolGlow() {
    setIsGlowActive(true);
    playGlowTone();
    triggerHaptic("react");
    setTimeout(function() {
      setIsGlowActive(false);
      maybeShowInterstitial(false);
    }, 5000);
  }

  // Trigger Thermite
  function triggerThermite() {
    if (isThermiteIgnited) return;
    setIsThermiteIgnited(true);
    playWhoosh();
    setTimeout(playExplode, 300);
    triggerHaptic("explode");
    setTimeout(function() {
      setIsThermiteIgnited(false);
      maybeShowInterstitial(false);
    }, 4500);
  }

  // Trigger Alkali Boom
  function triggerAlkaliBoom() {
    if (isAlkaliExploded) return;
    setIsAlkaliExploded(true);
    playFizz();
    setTimeout(function() {
      playExplode();
      triggerHaptic("explode");
    }, 700);
    setTimeout(function() {
      setIsAlkaliExploded(false);
      maybeShowInterstitial(false);
    }, 3500);
  }

  return (
    <div style={{ position:"fixed",inset:0,background:"rgba(3,5,12,.92)",backdropFilter:"blur(8px)",zIndex:2000,display:"flex",alignItems:"center",justifyContent:"center",padding:10 }} onClick={onClose}>
      <div onClick={function(e){e.stopPropagation();}} style={{ background:isDarkRoom && fxTab === "luminol" ? "#02040a" : (T.isLight?"#fff":"#0c101a"),border:"2px solid #00e5ff",borderRadius:18,padding:14,maxWidth:460,width:"100%",maxHeight:"92vh",display:"flex",flexDirection:"column",boxShadow:"0 12px 48px rgba(0,229,255,.3)",transition:"background 0.5s ease" }}>
        
        {/* Floating Toast */}
        {toast && (
          <div style={{ position:"fixed",top:40,left:"50%",transform:"translateX(-50%)",background:"#00e676",color:"#000",padding:"6px 16px",borderRadius:20,fontSize:11,fontWeight:900,boxShadow:"0 4px 20px rgba(0,230,118,.45)",zIndex:2100 }}>
            <span>✨</span> {toast}
          </div>
        )}

        {/* Modal Header */}
        <div style={{ display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:10 }}>
          <div>
            <div style={{ display:"flex",alignItems:"center",gap:6 }}>
              <span style={{ fontSize:22 }}>💥</span>
              <span style={{ fontSize:16,fontWeight:900,color:"#00e5ff",letterSpacing:1 }}>MEGA FX CHEMISTRY STUDIO</span>
              <span style={{ fontSize:11,background:"linear-gradient(135deg,#ff1744,#ff4081)",color:"#fff",padding:"1px 6px",borderRadius:10,fontWeight:900 }}>VIRAL</span>
            </div>
            <div style={{ fontSize:11,color:T.textDim,marginTop:2 }}>
              High-Sensory Visual Physics • Viral Reactions Simulator
            </div>
          </div>
          <button aria-label="Close" onClick={onClose} style={{ background:T.surfaceAlt,border:"none",borderRadius:8,width:28,height:28,color:T.textDim,fontSize:16,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center" }}>✕</button>
        </div>

        {/* FX Switcher Tabs */}
        <div style={{ display:"flex",background:T.surfaceAlt,padding:3,borderRadius:10,gap:4,marginBottom:10,border:"1px solid "+T.borderSoft,overflowX:"auto" }}>
          {[
            ["elephant", "🐘 Elephant Toothpaste"],
            ["luminol", "✨ Luminol Glow"],
            ["thermite", "🌋 Thermite 2500°C"],
            ["alkali", "💥 Alkali Boom"]
          ].map(function(pair) {
            var on = fxTab === pair[0];
            return (
              <button
                key={pair[0]}
                onClick={function(){ setFxTab(pair[0]); playBeep("tick"); }}
                style={{
                  flex:1,padding:"7px 6px",borderRadius:8,border:"none",fontSize:11,fontWeight:800,
                  cursor:"pointer",fontFamily:"inherit",whiteSpace:"nowrap",
                  background:on?"linear-gradient(135deg,#00e5ff,#0091ea)":"transparent",
                  color:on?"#000":T.textDim
                }}
              >
                {pair[1]}
              </button>
            );
          })}
        </div>

        {/* ═══ TAB 1: ELEPHANT TOOTHPASTE ═══ */}
        {fxTab === "elephant" && (
          <div style={{ display:"flex",flexDirection:"column",gap:8,overflowY:"auto" }}>
            
            {/* Visual Canvas Stage */}
            <div data-dark="1" style={{ height:180,background:"radial-gradient(ellipse at bottom,#152033 0%,#090d16 80%)",borderRadius:12,border:"1.5px solid rgba(0,229,255,.3)",position:"relative",overflow:"hidden",display:"flex",alignItems:"flex-end",justifyContent:"center",paddingBottom:12 }}>
              
              {/* Steamy Vapor clouds */}
              {isFoaming && (
                <div style={{ position:"absolute",top:10,left:"50%",transform:"translateX(-50%)",fontSize:22,animation:"float 1.2s infinite",opacity:0.75 }}>
                  💨 ☁️ ♨️
                </div>
              )}

              {/* Live Temperature Readout */}
              <div style={{ position:"absolute",top:8,right:10,background:"rgba(0,0,0,.6)",borderRadius:8,padding:"3px 8px",border:"1px solid "+(foamTemp>70?"#ff5252":"#00e676"),fontSize:11,fontWeight:900,color:foamTemp>70?"#ff5252":"#00e676" }}>
                🌡️ {foamTemp}°C {foamTemp > 70 ? "(BOILING STEAM)" : ""}
              </div>

              {/* Erlenmeyer Flask SVG + Erupting Foam Column */}
              <div style={{ position:"relative",width:100,display:"flex",flexDirection:"column",alignItems:"center" }}>
                
                {/* Erupting Foam Column */}
                <div
                  style={{
                    position:"absolute",bottom:38,width:hasSoap ? 44 : 20,
                    height:foamHeight,
                    background:"linear-gradient(180deg, #ffffff 0%, " + foamColor + " 60%, " + foamColor + " 100%)",
                    borderRadius:"24px 24px 6px 6px",
                    boxShadow:"0 0 24px " + foamColor + ", 0 -8px 20px rgba(255,255,255,0.7)",
                    transition:"height 0.08s ease-out",
                    zIndex:2
                  }}
                >
                  {isFoaming && (
                    <div style={{ position:"absolute",top:-12,left:"50%",transform:"translateX(-50%)",width:56,height:24,background:"#fff",borderRadius:"50%",filter:"blur(1px)",opacity:0.9 }} />
                  )}
                </div>

                {/* Glass Flask */}
                <svg width="80" height="70" viewBox="0 0 80 70" style={{ zIndex:3 }}>
                  <path d="M 32 10 L 32 25 L 12 62 Q 10 66 16 66 L 64 66 Q 70 66 68 62 L 48 25 L 48 10 Z" fill="rgba(255,255,255,0.06)" stroke="#00e5ff" strokeWidth="2"/>
                  {/* Liquid Pool */}
                  <path d="M 16 64 L 64 64 L 60 52 L 20 52 Z" fill={foamColor} opacity="0.8"/>
                </svg>

              </div>
            </div>

            {/* Controls */}
            <div style={{ background:T.surfaceAlt,borderRadius:10,padding:10,border:"1px solid "+T.borderSoft }}>
              <div style={{ fontSize:11,fontWeight:800,color:T.textDim,marginBottom:4 }}>CONCENTRATION (Strength):</div>
              <div style={{ display:"flex",gap:4,marginBottom:8 }}>
                {[
                  [3, "3% Household Antiseptic"],
                  [12, "12% Salon Strength"],
                  [30, "30% Rocket Grade 🚀"]
                ].map(function(item) {
                  var on = peroxideConc === item[0];
                  return (
                    <button
                      key={item[0]}
                      onClick={function(){ setPeroxideConc(item[0]); playBeep("tick"); }}
                      style={{ flex:1,padding:"5px 2px",borderRadius:6,fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit",background:on?"rgba(0,229,255,.2)":T.isLight?"#eee":"#182030",border:"1px solid "+(on?"#00e5ff":T.borderSoft),color:on?"#00e5ff":T.textDim }}
                    >
                      {item[1]}
                    </button>
                  );
                })}
              </div>

              <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8 }}>
                <span style={{ fontSize:11,fontWeight:800,color:T.textDim }}>FOAM DYE COLOR:</span>
                <div style={{ display:"flex",gap:4 }}>
                  {[
                    ["#00e5ff", "Cyan"],
                    ["#ffd54f", "Gold"],
                    ["#ff4081", "Pink"],
                    ["#00e676", "Green"]
                  ].map(function(c) {
                    return (
                      <button
                        key={c[0]}
                        onClick={function(){ setFoamColor(c[0]); playBeep("tick"); }}
                        style={{ width:20,height:20,borderRadius:"50%",background:c[0],border:"2px solid "+(foamColor===c[0]?"#fff":"transparent"),cursor:"pointer" }}
                      />
                    );
                  })}
                </div>
              </div>

              <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center" }}>
                <span style={{ fontSize:11,fontWeight:800,color:T.textDim }}>DISH SOAP (Foam Agent):</span>
                <button
                  onClick={function(){ setHasSoap(!hasSoap); playBeep("tick"); }}
                  style={{ padding:"3px 10px",borderRadius:6,fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit",background:hasSoap?"rgba(0,230,118,.2)":"rgba(255,80,80,.2)",border:"1px solid "+(hasSoap?"#00e676":"#ff5252"),color:hasSoap?"#00e676":"#ff5252" }}
                >
                  {hasSoap ? "🧼 Soap ON (Massive Foam)" : "🚫 No Soap (Steam Only)"}
                </button>
              </div>
            </div>

            {/* Erupt Button */}
            <button
              onClick={triggerElephantToothpaste}
              disabled={isFoaming}
              style={{ width:"100%",padding:"12px 0",background:"linear-gradient(135deg,#00e5ff,#00b0ff)",border:"none",borderRadius:10,color:"#000",fontSize:14,fontWeight:900,cursor:isFoaming?"default":"pointer",fontFamily:"inherit",letterSpacing:1,boxShadow:"0 4px 16px rgba(0,229,255,.35)" }}
            >
              {isFoaming ? "🌋 FOAM ERUPTING..." : "🚀 ERUPT ELEPHANT TOOTHPASTE!"}
            </button>

            {/* 1-Click WhatsApp Share */}
            <button
              onClick={function(){
                var shareMsg = "🐘 LabCraft Elephant Toothpaste Eruption! 🌋\n" +
                  "Formula: 2H2O2 -[KI catalyst]-> 2H2O + O2 (Steamy Foam)\n" +
                  "Concentration: " + peroxideConc + "% Peroxide | Peak Temp: " + foamTemp + "°C\n\n" +
                  "Such a satisfying volcanic chemistry reaction! Try it free:\nhttps://play.google.com/store/apps/details?id=com.royals.labcraft";
                shareToSocial(shareMsg, "Elephant Toothpaste Experiment");
                triggerToast("Copied Elephant Toothpaste for WhatsApp! 🚀");
              }}
              style={{ width:"100%",padding:"11px 0",background:"linear-gradient(135deg,#25D366,#128C7E)",border:"none",borderRadius:8,color:"#fff",fontSize:12,fontWeight:900,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:6,boxShadow:"0 3px 12px rgba(37,211,102,.35)" }}
            >
              <span>💬</span>
              <span>Share on WhatsApp</span>
            </button>
          </div>
        )}

        {/* ═══ TAB 2: LUMINOL CHEMILUMINESCENCE ═══ */}
        {fxTab === "luminol" && (
          <div style={{ display:"flex",flexDirection:"column",gap:8,overflowY:"auto" }}>
            
            {/* Visual Dark Room Stage */}
            <div data-dark={isDarkRoom ? "1" : undefined} style={{ height:180,background:isDarkRoom?"#020409":"#f0f4f8",borderRadius:12,border:"1.5px solid "+(isGlowActive?"#00e5ff":"rgba(255,255,255,.1)"),position:"relative",overflow:"hidden",display:"flex",alignItems:"center",justifyContent:"center",transition: "transform 0.4s ease, opacity 0.4s ease, background-color 0.4s ease, border-color 0.4s ease" }}>
              
              {/* CSI Crime Scene Banner */}
              {isDarkRoom && isGlowActive && (
                <div style={{ position:"absolute",top:8,background:"rgba(0,229,255,.15)",border:"1px solid #00e5ff",borderRadius:6,padding:"2px 8px",fontSize:11,fontWeight:900,color:"#00e5ff",letterSpacing:1,animation:"glow 1.5s infinite" }}>
                  🚨 CSI FORENSIC BLOOD DETECTED (λ = 425 nm) 🚨
                </div>
              )}

              {/* Glowing Beaker / Flask */}
              <div style={{ position:"relative",display:"flex",flexDirection:"column",alignItems:"center" }}>
                
                {/* Neon Cyan Aura Glow */}
                {isGlowActive && (
                  <div style={{ position:"absolute",width:130,height:130,borderRadius:"50%",background:"radial-gradient(circle,rgba(0,229,255,.65) 0%,rgba(0,176,255,.25) 50%,transparent 70%)",filter:"blur(12px)",animation:"pulse 1.4s ease-in-out infinite" }} />
                )}

                <svg width="90" height="90" viewBox="0 0 90 90" style={{ zIndex:2 }}>
                  {/* Glass Beaker */}
                  <path d="M 25 15 L 25 75 Q 25 82 32 82 L 58 82 Q 65 82 65 75 L 65 15" fill={isDarkRoom?"rgba(255,255,255,0.03)":"rgba(0,0,0,0.03)"} stroke={isGlowActive?"#00e5ff":"#607d8b"} strokeWidth="2"/>
                  {/* Glowing Chemiluminescent Liquid */}
                  <rect
                    x="27" y={isGlowActive ? "42" : "55"} width="36" height={isGlowActive ? "38" : "25"}
                    fill={isGlowActive ? "#00e5ff" : (isDarkRoom ? "#0d2b38" : "#80deea")}
                    opacity={isGlowActive ? "0.95" : "0.5"}
                    style={{ filter: isGlowActive ? "drop-shadow(0 0 10px #00e5ff)" : "none", transition: "transform 0.3s ease, opacity 0.3s ease, background-color 0.3s ease, border-color 0.3s ease" }}
                  />
                  {/* Swirling Vortex */}
                  {isGlowActive && (
                    <circle cx="45" cy="62" r="8" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="6,4">
                      <animateTransform attributeName="transform" type="rotate" from="0 45 62" to="360 45 62" dur="1s" repeatCount="indefinite"/>
                    </circle>
                  )}
                </svg>

                {/* Rising Photons / Sparkles */}
                {isGlowActive && (
                  <div style={{ position:"absolute",top:-10,fontSize:14,animation:"float 1s infinite" }}>
                    ✨ 🔹 💫
                  </div>
                )}
              </div>
            </div>

            {/* Controls */}
            <div style={{ background:T.surfaceAlt,borderRadius:10,padding:10,border:"1px solid "+T.borderSoft }}>
              <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8 }}>
                <span style={{ fontSize:11,fontWeight:800,color:T.textDim }}>ROOM LIGHTING (Ambience):</span>
                <button
                  onClick={function(){ setIsDarkRoom(!isDarkRoom); playBeep("tick"); }}
                  style={{ padding:"4px 10px",borderRadius:6,fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit",background:isDarkRoom?"rgba(0,229,255,.2)":"rgba(255,215,0,.2)",border:"1px solid "+(isDarkRoom?"#00e5ff":"#ffd700"),color:isDarkRoom?"#00e5ff":"#ffd700" }}
                >
                  {isDarkRoom ? "🌙 Pitch Dark Room" : "💡 Lights ON"}
                </button>
              </div>

              <div style={{ fontSize:11,fontWeight:800,color:T.textDim,marginBottom:4 }}>CATALYST (Reaction Accelerator):</div>
              <div style={{ display:"flex",gap:4 }}>
                {[
                  ["blood", "🩸 Blood Iron (Fe³⁺)"],
                  ["bleach", "🧴 Bleach (NaClO)"],
                  ["kmno4", "🟣 KMnO4 Catalyst"]
                ].map(function(item) {
                  var on = luminolCatalyst === item[0];
                  return (
                    <button
                      key={item[0]}
                      onClick={function(){ setLuminolCatalyst(item[0]); playBeep("tick"); }}
                      style={{ flex:1,padding:"5px 2px",borderRadius:6,fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit",background:on?"rgba(0,229,255,.2)":T.isLight?"#eee":"#182030",border:"1px solid "+(on?"#00e5ff":T.borderSoft),color:on?"#00e5ff":T.textDim }}
                    >
                      {item[1]}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Pour & Glow Button */}
            <button
              onClick={triggerLuminolGlow}
              disabled={isGlowActive}
              style={{ width:"100%",padding:"12px 0",background:"linear-gradient(135deg,#00e5ff,#0091ea)",border:"none",borderRadius:10,color:"#000",fontSize:14,fontWeight:900,cursor:isGlowActive?"default":"pointer",fontFamily:"inherit",letterSpacing:1,boxShadow:"0 4px 16px rgba(0,229,255,.35)" }}
            >
              {isGlowActive ? "✨ EMITTING NEON BLUE PHOTONS..." : "✨ POUR & TRIGGER CHEMILUMINESCENCE!"}
            </button>

            {/* 1-Click WhatsApp Share */}
            <button
              onClick={function(){
                var shareMsg = "✨ LabCraft Luminol Blue Chemiluminescence! 🌌\n" +
                  "Equation: C8H7N3O2 + 2H2O2 + 2OH- -> C8H5NO4(2-) + N2 + 4H2O + Cold Blue Light (425 nm)!\n" +
                  "Forensics / CSI blood detection science experiment.\n\n" +
                  "Watch the neon blue glow in the dark! Try it free:\nhttps://play.google.com/store/apps/details?id=com.royals.labcraft";
                shareToSocial(shareMsg, "Luminol Glow Experiment");
                triggerToast("Copied Luminol Glow for WhatsApp! 🚀");
              }}
              style={{ width:"100%",padding:"9px 0",background:"rgba(37,211,102,.15)",border:"1px solid rgba(37,211,102,.4)",borderRadius:8,color:"#25D366",fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:6 }}
            >
              <span>💬</span>
              <span>Share on WhatsApp</span>
            </button>
          </div>
        )}

        {/* ═══ TAB 3: THERMITE ═══ */}
        {fxTab === "thermite" && (
          <div style={{ display:"flex",flexDirection:"column",gap:8 }}>
            <div data-dark="1" style={{ height:180,background:"#080402",borderRadius:12,border:"1.5px solid #ff3d00",position:"relative",overflow:"hidden",display:"flex",alignItems:"center",justifyContent:"center" }}>
              {isThermiteIgnited && (
                <div style={{ position:"absolute",inset:0,background:"radial-gradient(circle,#ffffff 0%,#ff3d00 40%,#ff9100 70%,transparent 100%)",opacity:0.85,animation:"pulse 0.2s infinite" }} />
              )}
              <div style={{ zIndex:2,textAlign:"center" }}>
                <div style={{ fontSize:44 }}>{isThermiteIgnited ? "💥🔥" : "🪨"}</div>
                <div style={{ fontSize:14,fontWeight:900,color:isThermiteIgnited?"#ffffff":"#ff3d00" }}>
                  {isThermiteIgnited ? "2500°C MOLTEN IRON FLOWING!" : "2Al + Fe2O3 (Thermite Mixture)"}
                </div>
              </div>
            </div>
            <button
              onClick={triggerThermite}
              disabled={isThermiteIgnited}
              style={{ width:"100%",padding:"12px 0",background:"linear-gradient(135deg,#ff3d00,#ff9100)",border:"none",borderRadius:10,color:"#fff",fontSize:14,fontWeight:900,cursor:isThermiteIgnited?"default":"pointer",fontFamily:"inherit" }}
            >
              {isThermiteIgnited ? "🔥 THERMITE BURNING (2500°C)..." : "⚡ IGNITE MAGNESIUM FUSE!"}
            </button>
          </div>
        )}

        {/* ═══ TAB 4: ALKALI BOOM ═══ */}
        {fxTab === "alkali" && (
          <div style={{ display:"flex",flexDirection:"column",gap:8 }}>
            <div data-dark="1" style={{ height:180,background:"radial-gradient(ellipse at bottom,#1a1329 0%,#090510 80%)",borderRadius:12,border:"1.5px solid #b388ff",position:"relative",overflow:"hidden",display:"flex",alignItems:"center",justifyContent:"center" }}>
              {isAlkaliExploded && (
                <div style={{ position:"absolute",inset:0,background:"radial-gradient(circle,#ea80fc 0%,#7c4dff 50%,transparent 80%)",opacity:0.8,animation:"pulse 0.3s infinite" }} />
              )}
              <div style={{ zIndex:2,textAlign:"center" }}>
                <div style={{ fontSize:44 }}>{isAlkaliExploded ? "💥⚡" : "💧"}</div>
                <div style={{ fontSize:14,fontWeight:900,color:isAlkaliExploded?"#ea80fc":"#b388ff" }}>
                  {isAlkaliExploded ? "LILAC HYDROGEN FIREBALL!" : "Metal + Water Reaction Tank"}
                </div>
              </div>
            </div>
            <div style={{ display:"flex",gap:4 }}>
              {[["na","Sodium (Yellow Fire)"],["k","Potassium (Lilac Fire) 💜"],["cs","Caesium (Violent Shockwave)"]].map(function(item){
                var on = alkaliMetal === item[0];
                return (
                  <button key={item[0]} onClick={function(){ setAlkaliMetal(item[0]); playBeep("tick"); }} style={{ flex:1,padding:"6px 2px",borderRadius:6,fontSize:11,fontWeight:800,fontFamily:"inherit",cursor:"pointer",background:on?"rgba(179,136,255,.25)":T.surfaceAlt,border:"1px solid "+(on?"#b388ff":T.borderSoft),color:on?"#b388ff":T.textDim }}>
                    {item[1]}
                  </button>
                );
              })}
            </div>
            <button
              onClick={triggerAlkaliBoom}
              disabled={isAlkaliExploded}
              style={{ width:"100%",padding:"12px 0",background:"linear-gradient(135deg,#b388ff,#7c4dff)",border:"none",borderRadius:10,color:"#000",fontSize:14,fontWeight:900,cursor:isAlkaliExploded?"default":"pointer",fontFamily:"inherit" }}
            >
              {isAlkaliExploded ? "💥 DETONATING IN WATER..." : "💣 DROP METAL IN WATER TANK!"}
            </button>
          </div>
        )}

      </div>
    </div>
  );
}



/* ═══════════════════════════════════════════════════════════════════════
   MAD SCIENTIST ID CARD GENERATOR (Viral 3D Holographic Badge & Android Share)
   ═══════════════════════════════════════════════════════════════════════ */

var SCIENTIST_AVATARS = [
  { id: "goggles", name: "Lab Goggles 🥼", emoji: "🥼", quote: "Safety third, science first!" },
  { id: "hazmat", name: "Hazmat Suit ☣️", emoji: "☣️", quote: "Biohazard level: Maximum!" },
  { id: "einstein", name: "Mad Genius ⚡", emoji: "⚡", quote: "E = mc² + chai!" },
  { id: "cyber", name: "Cyber Alchemist 🕶️", emoji: "🕶️", quote: "Synthesizing nano-isotopes." },
  { id: "radioactive", name: "Isotope Skull ☢️", emoji: "☢️", quote: "Glowing in the dark since 1898." },
  { id: "wizard", name: "Ancient Alchemist 🧙‍♂️", emoji: "🧙‍♂️", quote: "Transmuting lead into gold!" },
  { id: "cat", name: "Schrödinger's Cat 🐱", emoji: "🐱", quote: "Simultaneously blown up and alive." },
  { id: "beaker", name: "Sentient Beaker 🧪", emoji: "🧪", quote: "Please do not shake me!" }
];

var SCIENTIST_THEMES = [
  { id: "neon_cyber", name: "Cyber Matrix", primary: "#00e5ff", secondary: "#ff007f", bg1: "#060914", bg2: "#0b1528", border: "#00e5ff", stamp: "rgba(0,229,255,0.85)" },
  { id: "radioactive", name: "Radioactive Lime", primary: "#00e676", secondary: "#76ff03", bg1: "#061208", bg2: "#0d2612", border: "#00e676", stamp: "rgba(0,230,118,0.85)" },
  { id: "biohazard", name: "Biohazard Amber", primary: "#ff6d00", secondary: "#ffd600", bg1: "#140a05", bg2: "#26150a", border: "#ff6d00", stamp: "rgba(255,109,0,0.85)" },
  { id: "dark_matter", name: "Quantum Purple", primary: "#d500f9", secondary: "#651fff", bg1: "#120516", bg2: "#220a2b", border: "#d500f9", stamp: "rgba(213,0,249,0.85)" },
  { id: "gold_foil", name: "Nobel Gold", primary: "#ffd700", secondary: "#ffab00", bg1: "#141105", bg2: "#29220a", border: "#ffd700", stamp: "rgba(255,215,0,0.85)" }
];

var SCIENTIST_TITLES = [
  "💥 Master of Accidental Explosions",
  "⚡ Noble Gas Whisperer",
  "🧬 Organic Reaction Synthesizer",
  "☢️ Radioactivity & Isotope Specialist",
  "🔥 Thermite Pyrotechnician (2500°C)",
  "🔮 Master of Dark Alchemy",
  "📚 NEET / JEE Reaction Hacker",
  "💀 Glassware Destroyer Level 10"
];

var SCIENTIST_PRESETS = [
  { name: "Dr. Heisenberg Singh", title: "💥 Master of Accidental Explosions", avatar: "goggles", theme: "biohazard", elem: "U" },
  { name: "Prof. Bunsen Chacha", title: "🔥 Thermite Pyrotechnician (2500°C)", avatar: "einstein", theme: "radioactive", elem: "K" },
  { name: "Chatur Alchemist", title: "📚 NEET / JEE Reaction Hacker", avatar: "hazmat", theme: "neon_cyber", elem: "Au" },
  { name: "Madam Curie Devi", title: "☢️ Radioactivity & Isotope Specialist", avatar: "radioactive", theme: "dark_matter", elem: "Ra" },
  { name: "Oppenheimer 2.0", title: "💀 Glassware Destroyer Level 10", avatar: "cyber", theme: "biohazard", elem: "Pu" },
  { name: "Prof. Jholachhap", title: "⚡ Noble Gas Whisperer", avatar: "beaker", theme: "radioactive", elem: "Na" },
  { name: "Quantum Cat Lord", title: "🧬 Organic Reaction Synthesizer", avatar: "cat", theme: "neon_cyber", elem: "Ne" },
  { name: "Dark Alchemy Babu", title: "🔮 Master of Dark Alchemy", avatar: "wizard", theme: "gold_foil", elem: "Hg" }
];

var POPULAR_CORE_ELEMENTS = [
  { sym: "U", z: 92, name: "Uranium", cat: "Actinide" },
  { sym: "Pu", z: 94, name: "Plutonium", cat: "Actinide" },
  { sym: "Ra", z: 88, name: "Radium", cat: "Alkaline Earth" },
  { sym: "K", z: 19, name: "Potassium", cat: "Alkali Metal" },
  { sym: "Na", z: 11, name: "Sodium", cat: "Alkali Metal" },
  { sym: "Au", z: 79, name: "Gold", cat: "Transition Metal" },
  { sym: "Pt", z: 78, name: "Platinum", cat: "Transition Metal" },
  { sym: "Hg", z: 80, name: "Mercury", cat: "Transition Metal" },
  { sym: "Ne", z: 10, name: "Neon", cat: "Noble Gas" },
  { sym: "O", z: 8, name: "Oxygen", cat: "Nonmetal" },
  { sym: "H", z: 1, name: "Hydrogen", cat: "Nonmetal" },
  { sym: "C", z: 6, name: "Carbon", cat: "Nonmetal" }
];

function drawScientistIDCard(canvas, data) {
  if (!canvas) return;
  var ctx = canvas.getContext("2d");
  var W = 840, H = 1200;
  canvas.width = W;
  canvas.height = H;

  var th = data.themeObj || SCIENTIST_THEMES[0];
  var primary = th.primary;
  var secondary = th.secondary;

  // Background Gradient
  var bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, th.bg1);
  bgGrad.addColorStop(1, th.bg2);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Carbon Fiber / Cyber Dot Grid
  ctx.fillStyle = "rgba(255,255,255,0.035)";
  for (var gx = 30; gx < W; gx += 20) {
    for (var gy = 30; gy < H; gy += 20) {
      ctx.fillRect(gx, gy, 2, 2);
    }
  }

  // Rounded Card Inner Frame
  ctx.save();
  ctx.strokeStyle = primary;
  ctx.lineWidth = 4;
  ctx.shadowColor = primary;
  ctx.shadowBlur = 18;
  roundRect(ctx, 24, 24, W - 48, H - 48, 28);
  ctx.stroke();
  ctx.restore();

  // Subtle Hologram Overlay Sheen on Card Border
  var holoGrad = ctx.createLinearGradient(0, 0, W, H);
  holoGrad.addColorStop(0, "rgba(0, 229, 255, 0.1)");
  holoGrad.addColorStop(0.3, "rgba(255, 0, 127, 0.08)");
  holoGrad.addColorStop(0.7, "rgba(255, 215, 0, 0.08)");
  holoGrad.addColorStop(1, "rgba(0, 230, 118, 0.1)");
  ctx.fillStyle = holoGrad;
  roundRect(ctx, 24, 24, W - 48, H - 48, 28);
  ctx.fill();

  // Top Hazard Caution Diagonal Stripes
  ctx.save();
  ctx.beginPath();
  roundRect(ctx, 28, 28, W - 56, 18, 6);
  ctx.clip();
  for (var sx = -20; sx < W + 40; sx += 30) {
    ctx.fillStyle = "#ffd600";
    ctx.beginPath();
    ctx.moveTo(sx, 28);
    ctx.lineTo(sx + 15, 28);
    ctx.lineTo(sx - 5, 46);
    ctx.lineTo(sx - 20, 46);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#111";
    ctx.beginPath();
    ctx.moveTo(sx + 15, 28);
    ctx.lineTo(sx + 30, 28);
    ctx.lineTo(sx + 10, 46);
    ctx.lineTo(sx - 5, 46);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Bottom Hazard Caution Diagonal Stripes
  ctx.save();
  ctx.beginPath();
  roundRect(ctx, 28, H - 46, W - 56, 18, 6);
  ctx.clip();
  for (var bx = -20; bx < W + 40; bx += 30) {
    ctx.fillStyle = "#ffd600";
    ctx.beginPath();
    ctx.moveTo(bx, H - 46);
    ctx.lineTo(bx + 15, H - 46);
    ctx.lineTo(bx - 5, H - 28);
    ctx.lineTo(bx - 20, H - 28);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#111";
    ctx.beginPath();
    ctx.moveTo(bx + 15, H - 46);
    ctx.lineTo(bx + 30, H - 46);
    ctx.lineTo(bx + 10, H - 28);
    ctx.lineTo(bx - 5, H - 28);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Lanyard Slot Cutout
  ctx.save();
  ctx.fillStyle = "#05060a";
  ctx.strokeStyle = "#888";
  ctx.lineWidth = 3;
  roundRect(ctx, W / 2 - 60, 56, 120, 18, 9);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Department Header Text
  ctx.fillStyle = primary;
  ctx.font = "900 18px sans-serif";
  ctx.letterSpacing = "2px";
  ctx.fillText("DEPARTMENT OF CLASSIFIED MAD SCIENCE & ALCHEMY", 54, 110);

  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.font = "700 13px sans-serif";
  ctx.letterSpacing = "1.5px";
  ctx.fillText("GLOBAL COVERT CHEMICAL CLEARANCE • HAZMAT V", 54, 134);

  // Gold Hologram Microchip on Top Right
  drawGoldMicrochip(ctx, W - 170, 78, 110, 74);

  // Photo Frame on Left
  var px = 54, py = 168, pw = 240, ph = 260;
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.65)";
  ctx.strokeStyle = primary;
  ctx.lineWidth = 3;
  roundRect(ctx, px, py, pw, ph, 16);
  ctx.fill();
  ctx.stroke();

  // Avatar inside Photo Box
  ctx.textAlign = "center";
  ctx.font = "110px sans-serif";
  ctx.fillText(data.avatarEmoji || "🥼", px + pw / 2, py + 150);

  // Biometric Targeting Crosshairs
  ctx.strokeStyle = "rgba(0,229,255,0.4)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  // Target ring
  ctx.arc(px + pw / 2, py + 120, 68, 0, Math.PI * 2);
  ctx.stroke();
  // Corner markers
  drawReticleCorners(ctx, px + 12, py + 12, pw - 24, ph - 24, 14);

  // Photo Footer Pill
  ctx.fillStyle = "rgba(0, 230, 118, 0.2)";
  roundRect(ctx, px + 16, py + ph - 38, pw - 32, 24, 6);
  ctx.fill();
  ctx.fillStyle = "#00e676";
  ctx.font = "900 11px monospace";
  ctx.fillText("BIOMETRIC ID: ACTIVE 🟢", px + pw / 2, py + ph - 22);
  ctx.restore();

  // Scientist Identity Details (Right of Photo)
  var ix = 320;
  ctx.textAlign = "left";

  // License No
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.font = "700 12px monospace";
  ctx.fillText("SECURITY CLEARANCE ID: " + (data.licenseId || "LC-2026-X892"), ix, 192);

  // Scientist Name (Auto-scaled)
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 28px sans-serif";
  ctx.shadowColor = primary;
  ctx.shadowBlur = 12;
  var nameText = data.name || "Dr. Heisenberg Singh";
  if (ctx.measureText(nameText).width > 440) {
    ctx.font = "900 22px sans-serif";
  }
  ctx.fillText(nameText, ix, 232);
  ctx.shadowBlur = 0;

  // Title / Specialization Tag Pill
  ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
  roundRect(ctx, ix, 254, 460, 36, 8);
  ctx.fill();
  ctx.strokeStyle = primary;
  ctx.lineWidth = 1.5;
  roundRect(ctx, ix, 254, 460, 36, 8);
  ctx.stroke();

  ctx.fillStyle = primary;
  ctx.font = "900 14px sans-serif";
  ctx.fillText(data.title || "💥 Master of Accidental Explosions", ix + 14, 277);

  // Clearance Level Tag
  ctx.fillStyle = "rgba(255, 215, 0, 0.15)";
  roundRect(ctx, ix, 304, 220, 28, 6);
  ctx.fill();
  ctx.fillStyle = "#ffd700";
  ctx.font = "900 11px monospace";
  ctx.fillText("CLEARANCE: LEVEL 5 ⚡", ix + 10, 322);

  // Danger Rating Tag
  ctx.fillStyle = "rgba(255, 64, 129, 0.18)";
  roundRect(ctx, ix + 230, 304, 230, 28, 6);
  ctx.fill();
  ctx.fillStyle = "#ff4081";
  ctx.font = "900 11px monospace";
  ctx.fillText("DANGER: CATASTROPHIC ☢️", ix + 240, 322);

  // Scientist Quote
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.font = "italic 13px sans-serif";
  var quote = data.avatarQuote || "Safety third, science first!";
  ctx.fillText('"' + quote + '"', ix, 365);

  // Issued Date & Expiry
  ctx.fillStyle = "rgba(255,255,255,0.4)";
  ctx.font = "600 11px monospace";
  ctx.fillText("ISSUED: " + (data.issueDate || "2026-11-13") + " | EXPIRES: NEVER (MAD GENIUS)", ix, 395);

  // ════ 4 REAL-TIME LAB CRAFT STATS ════
  var sy = 450;
  var cardW = 350, cardH = 92;

  // Stat Card 1: Reactions Discovered
  drawStatBadge(ctx, 54, sy, cardW, cardH, "🧪 REACTIONS DISCOVERED", data.reactionsCount + " / 65 UNLOCKED", primary, "#00e5ff");

  // Stat Card 2: Explosions Caused
  drawStatBadge(ctx, 436, sy, cardW, cardH, "💥 VOLATILE EXPLOSIONS", data.explosionsCount + " DETONATED", "#ff5722", "#ff1744");

  // Stat Card 3: Daily Chemle Streak
  drawStatBadge(ctx, 54, sy + 110, cardW, cardH, "🔥 DAILY CHEMLE STREAK", data.chemleStreak + " DAYS UNBROKEN", "#ffab00", "#ffd600");

  // Stat Card 4: Signature Element
  var elemInfo = "[" + (data.elemZ || 92) + "] " + (data.elemSym || "U") + " • " + (data.elemName || "Uranium");
  drawStatBadge(ctx, 436, sy + 110, cardW, cardH, "⚛️ SIGNATURE ELEMENT", elemInfo, "#76ff03", "#00e676");

  // Middle Holographic Council Rosette Seal
  drawHologramSeal(ctx, 210, 770, 75, th);

  // Angled Rubber Stamp (Official Warning Stamp)
  ctx.save();
  ctx.translate(560, 760);
  ctx.rotate(-11 * Math.PI / 180);
  ctx.strokeStyle = th.stamp || "rgba(255, 23, 68, 0.88)";
  ctx.lineWidth = 3.5;
  roundRect(ctx, -190, -36, 380, 72, 10);
  ctx.stroke();

  ctx.strokeStyle = th.stamp || "rgba(255, 23, 68, 0.88)";
  ctx.lineWidth = 1.5;
  roundRect(ctx, -184, -30, 368, 60, 7);
  ctx.stroke();

  ctx.fillStyle = th.stamp || "rgba(255, 23, 68, 0.88)";
  ctx.textAlign = "center";
  ctx.font = "900 15px sans-serif";
  ctx.letterSpacing = "1.5px";
  ctx.fillText("APPROVED FOR VOLATILE SYNTHESIS 🧪", 0, -6);
  ctx.font = "800 11px sans-serif";
  ctx.fillText("DO NOT EXTINGUISH WITH WATER 🚫💧", 0, 16);
  ctx.restore();

  // Procedural Barcode
  var bx = 54, by = 880, bw = 540, bh = 65;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(bx, by, bw, bh);

  // Barcode Stripes
  ctx.fillStyle = "#000000";
  var seed = 42;
  for (var cx = bx + 12; cx < bx + bw - 12; cx += 5) {
    seed = (seed * 9301 + 49297) % 233280;
    var barW = (seed % 3) + 1;
    ctx.fillRect(cx, by, barW, bh);
  }

  // Human Readable Barcode Text
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.font = "700 12px monospace";
  ctx.textAlign = "left";
  ctx.fillText("* " + (data.licenseId || "LC-2026-X892") + "-HAZMAT-LVL5 *", bx + 140, by + bh + 22);

  // QR Code Matrix Simulation Box
  drawQRMatrixCode(ctx, W - 195, 860, 140, 140);

  // Footer Certification Watermark
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.font = "600 11px sans-serif";
  ctx.letterSpacing = "1px";
  ctx.fillText("LAB CRAFT: CHEMISTRY SIMULATOR • OFFICIAL VERIFIED MAD SCIENTIST LICENSE", W / 2, H - 70);
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  ctx.font = "500 10px monospace";
  ctx.fillText("AUTH CODE: SHA256-LC-ALCHEMIST-PASS-2026 • ALL RIGHTS RESERVED", W / 2, H - 54);
}

function drawStatBadge(ctx, x, y, w, h, label, value, col1, col2) {
  ctx.save();
  ctx.fillStyle = "rgba(8, 12, 24, 0.75)";
  roundRect(ctx, x, y, w, h, 12);
  ctx.fill();

  var grad = ctx.createLinearGradient(x, y, x + w, y);
  grad.addColorStop(0, col1);
  grad.addColorStop(1, col2);
  ctx.strokeStyle = grad;
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 12);
  ctx.stroke();

  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.font = "800 11px sans-serif";
  ctx.letterSpacing = "1px";
  ctx.textAlign = "left";
  ctx.fillText(label, x + 16, y + 28);

  ctx.fillStyle = "#ffffff";
  ctx.font = "900 17px sans-serif";
  ctx.fillText(value, x + 16, y + 62);
  ctx.restore();
}

function drawGoldMicrochip(ctx, x, y, w, h) {
  ctx.save();
  var gold = ctx.createLinearGradient(x, y, x + w, y + h);
  gold.addColorStop(0, "#ffe082");
  gold.addColorStop(0.5, "#ffd54f");
  gold.addColorStop(1, "#ffb300");
  ctx.fillStyle = gold;
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();

  ctx.strokeStyle = "#8d6e63";
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, w, h, 8);
  ctx.stroke();

  // Contact line divisions
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y + h * 0.35); ctx.lineTo(x + w, y + h * 0.35);
  ctx.moveTo(x, y + h * 0.65); ctx.lineTo(x + w, y + h * 0.65);
  ctx.moveTo(x + w * 0.35, y); ctx.lineTo(x + w * 0.35, y + h);
  ctx.moveTo(x + w * 0.65, y); ctx.lineTo(x + w * 0.65, y + h);
  ctx.stroke();
  ctx.restore();
}

function drawHologramSeal(ctx, cx, cy, r, th) {
  ctx.save();
  var radGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, r);
  radGrad.addColorStop(0, "rgba(255,255,255,0.3)");
  radGrad.addColorStop(0.5, th.primary + "33");
  radGrad.addColorStop(1, th.secondary + "55");
  ctx.fillStyle = radGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = th.primary;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Orbital atomic rings
  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  ctx.lineWidth = 1.5;
  for (var i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, r - 12, (r - 12) * 0.4, (i * 60) * Math.PI / 180, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Atom nucleus
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(cx, cy, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.font = "800 9px monospace";
  ctx.textAlign = "center";
  ctx.fillText("INTERNATIONAL", cx, cy - r + 18);
  ctx.fillText("ALCHEMY COUNCIL", cx, cy + r - 10);
  ctx.restore();
}

function drawQRMatrixCode(ctx, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();

  ctx.fillStyle = "#000000";
  // 3 Large finder patterns in corners
  drawQRFinder(ctx, x + 8, y + 8, 30);
  drawQRFinder(ctx, x + w - 38, y + 8, 30);
  drawQRFinder(ctx, x + 8, y + h - 38, 30);

  // Procedural QR data dots
  var dotSize = 4;
  for (var r = y + 10; r < y + h - 10; r += 6) {
    for (var c = x + 10; c < x + w - 10; c += 6) {
      if ((r < y + 44 && c < x + 44) || (r < y + 44 && c > x + w - 44) || (r > y + h - 44 && c < x + 44)) continue;
      if (((r * 13 + c * 7) % 11) < 5) {
        ctx.fillRect(c, r, dotSize, dotSize);
      }
    }
  }
  ctx.restore();
}

function drawQRFinder(ctx, x, y, size) {
  ctx.fillStyle = "#000000";
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x + 4, y + 4, size - 8, size - 8);
  ctx.fillStyle = "#000000";
  ctx.fillRect(x + 8, y + 8, size - 16, size - 16);
}

function drawReticleCorners(ctx, x, y, w, h, len) {
  ctx.beginPath();
  // Top-left
  ctx.moveTo(x, y + len); ctx.lineTo(x, y); ctx.lineTo(x + len, y);
  // Top-right
  ctx.moveTo(x + w - len, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + len);
  // Bottom-left
  ctx.moveTo(x, y + h - len); ctx.lineTo(x, y + h); ctx.lineTo(x + len, y + h);
  // Bottom-right
  ctx.moveTo(x + w - len, y + h); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w, y + h - len);
  ctx.stroke();
}

function roundRect(ctx, x, y, width, height, radius) {
  if (typeof radius === 'number') {
    radius = {tl: radius, tr: radius, br: radius, bl: radius};
  } else {
    var defaultRadius = {tl: 0, tr: 0, br: 0, bl: 0};
    for (var side in defaultRadius) {
      radius[side] = radius[side] || defaultRadius[side];
    }
  }
  ctx.beginPath();
  ctx.moveTo(x + radius.tl, y);
  ctx.lineTo(x + width - radius.tr, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius.tr);
  ctx.lineTo(x + width, y + height - radius.br);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius.br, y + height);
  ctx.lineTo(x + radius.bl, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius.bl);
  ctx.lineTo(x, y + radius.tl);
  ctx.quadraticCurveTo(x, y, x + radius.tl, y);
  ctx.closePath();
}

function generateScientistShareText(data) {
  return "🪪 *LAB CRAFT: CLASSIFIED MAD SCIENTIST ID* 🧪💥\n" +
    "━━━━━━━━━━━━━━━━━━━━━━━\n" +
    "👤 *Codename:* " + (data.name || "Dr. Heisenberg Singh") + "\n" +
    "🏷️ *Clearance:* LEVEL 5 - HAZMAT CLASS V\n" +
    "⚡ *Title:* " + (data.title || "Master of Accidental Explosions") + "\n" +
    "🧪 *Reactions Discovered:* " + data.reactionsCount + " / 65\n" +
    "💥 *Explosions Caused:* " + data.explosionsCount + "\n" +
    "🔥 *Chemle Streak:* " + data.chemleStreak + " Days\n" +
    "⚛️ *Signature Element:* " + data.elemSym + " (" + data.elemName + " - " + data.elemZ + ")\n" +
    "⚠️ *Warning:* DO NOT EXTINGUISH WITH WATER!\n\n" +
    "🎮 Craft your own Mad Scientist ID in *Lab Craft*: Play & Discover 118 Elements!";
}

function MadScientistIDModal(props) {
  var showToast = props.showToast || function() {};
  var T = props.T || themeStyles("dark");
  var onClose = props.onClose;
  var unlockedReactions = props.unlockedReactions || [];

  // Load Saved Profile or Default
  var savedProfile = null;
  try {
    savedProfile = JSON.parse(localStorage.getItem("labcraft_mad_scientist_profile") || "null");
  } catch(e){}

  var [name, setName] = useState(savedProfile && savedProfile.name ? savedProfile.name : "Dr. Heisenberg Singh");
  var [avatarId, setAvatarId] = useState(savedProfile && savedProfile.avatarId ? savedProfile.avatarId : "goggles");
  var [title, setTitle] = useState(savedProfile && savedProfile.title ? savedProfile.title : SCIENTIST_TITLES[0]);
  var [themeId, setThemeId] = useState(savedProfile && savedProfile.themeId ? savedProfile.themeId : "biohazard");
  var [elemSym, setElemSym] = useState(savedProfile && savedProfile.elemSym ? savedProfile.elemSym : "U");
  var [licenseId, setLicenseId] = useState(savedProfile && savedProfile.licenseId ? savedProfile.licenseId : ("LC-2026-" + Math.floor(1000 + Math.random() * 9000)));

  // Calculate Real-time Stats
  var reactionsCount = unlockedReactions.length;
  var chemleStreak = 0;
  try {
    chemleStreak = loadChemleStats().currentStreak || 0;
  } catch(e){}

  // Track explosions count
  var explosionsCount = 14;
  try {
    var expStored = parseInt(localStorage.getItem("labcraft_explosions_count") || "0", 10);
    explosionsCount = Math.max(expStored, reactionsCount > 10 ? Math.floor(reactionsCount * 0.4) : 8);
  } catch(e){}

  var curAvatar = SCIENTIST_AVATARS.find(function(a){ return a.id === avatarId }) || SCIENTIST_AVATARS[0];
  var curTheme = SCIENTIST_THEMES.find(function(t){ return t.id === themeId }) || SCIENTIST_THEMES[0];
  var curElem = POPULAR_CORE_ELEMENTS.find(function(e){ return e.sym === elemSym }) || POPULAR_CORE_ELEMENTS[0];

  var canvasRef = useRef(null);
  var [cardTilt, setCardTilt] = useState({ rx: 0, ry: 0, glx: 50, gly: 50 });

  // Save profile changes
  useEffect(function() {
    try {
      localStorage.setItem("labcraft_mad_scientist_profile", JSON.stringify({
        name: name,
        avatarId: avatarId,
        title: title,
        themeId: themeId,
        elemSym: elemSym,
        licenseId: licenseId
      }));
    } catch(e){}
  }, [name, avatarId, title, themeId, elemSym, licenseId]);

  var getDataPackage = useCallback(function() {
    return {
      name: name,
      title: title,
      avatarId: avatarId,
      avatarEmoji: curAvatar.emoji,
      avatarQuote: curAvatar.quote,
      themeObj: curTheme,
      licenseId: licenseId,
      reactionsCount: reactionsCount,
      explosionsCount: explosionsCount,
      chemleStreak: chemleStreak,
      elemSym: curElem.sym,
      elemName: curElem.name,
      elemZ: curElem.z,
      issueDate: new Date().toISOString().slice(0, 10)
    };
  }, [name, title, avatarId, curAvatar, curTheme, licenseId, reactionsCount, explosionsCount, chemleStreak, curElem]);

  // Redraw Canvas on any state update
  useEffect(function() {
    if (canvasRef.current) {
      drawScientistIDCard(canvasRef.current, getDataPackage());
    }
  }, [getDataPackage]);

  // 3D Card Interactive Tilt
  var handleCardMove = function(e) {
    var rect = e.currentTarget.getBoundingClientRect();
    var clientX = e.clientX || (e.touches && e.touches[0] ? e.touches[0].clientX : rect.left + rect.width / 2);
    var clientY = e.clientY || (e.touches && e.touches[0] ? e.touches[0].clientY : rect.top + rect.height / 2);
    var x = clientX - rect.left;
    var y = clientY - rect.top;
    var rx = ((y - rect.height / 2) / (rect.height / 2)) * -14;
    var ry = ((x - rect.width / 2) / (rect.width / 2)) * 14;
    var glx = (x / rect.width) * 100;
    var gly = (y / rect.height) * 100;
    setCardTilt({ rx: rx, ry: ry, glx: glx, gly: gly });
  };

  var handleCardLeave = function() {
    setCardTilt({ rx: 0, ry: 0, glx: 50, gly: 50 });
  };

  // 1-Click Randomize Meme Scientist
  var handleRandomize = function() {
    playBeep("tick");
    var p = SCIENTIST_PRESETS[Math.floor(Math.random() * SCIENTIST_PRESETS.length)];
    setName(p.name);
    setTitle(p.title);
    setAvatarId(p.avatar);
    setThemeId(p.theme);
    setElemSym(p.elem);
    setLicenseId("LC-2026-" + Math.floor(1000 + Math.random() * 9000));
  };

  // WhatsApp Native / Web Share
  var handleShareCard = function() {
    playBeep("shutter");
    triggerHaptic("achievement");
    if (!canvasRef.current) return;
    var data = getDataPackage();
    var shareText = generateScientistShareText(data);
    var dataUrl = canvasRef.current.toDataURL("image/png");

    shareImageToSocial(dataUrl, shareText, "LabCraft Mad Scientist ID: " + data.name, function() {
      showToast("🚀 Shared Mad Scientist ID Card!");
    });
  };

  // Direct PNG Download
  var handleDownloadPNG = function() {
    playBeep("shutter");
    if (!canvasRef.current) return;
    var dataUrl = canvasRef.current.toDataURL("image/png");
    var saved = saveImageToDevice(dataUrl, "Scientist_ID_" + name.replace(/[^a-zA-Z0-9]/g, "_") + ".png");
    showToast(saved === "gallery" ? "💾 Saved to Gallery (LabCraft)" : saved ? "💾 ID Card Image Ready!" : "⚠️ Could not save the image");
    setTimeout(function() { maybeShowInterstitial(false); }, 600);
  };

  // Copy Text Status
  var handleCopyText = function() {
    playBeep("tick");
    var shareText = generateScientistShareText(getDataPackage());
    copyTextFallback(shareText, function() {
      showToast("📋 Scientist Badge Details Copied!");
    });
  };

  return (
    <div data-dark="1" style={{
      position: "fixed", inset: 0, zIndex: 9999,
      background: "rgba(3, 5, 14, 0.94)",
      backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)",
      display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
      padding: "10px", overflowY: "auto", fontFamily: "inherit"
    }}>
      {/* Offscreen High-Res Canvas */}
      <canvas ref={canvasRef} style={{ display: "none" }} />

      <div style={{
        maxWidth: 880, width: "100%", maxHeight: "96vh",
        background: "linear-gradient(145deg, #0d1122, #080a14)",
        border: "1.5px solid " + curTheme.border,
        borderRadius: 20, boxShadow: "0 10px 40px " + curTheme.border + "44",
        display: "flex", flexDirection: "column", overflow: "hidden"
      }}>
        {/* Header Bar */}
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "12px 18px", borderBottom: "1px solid rgba(255,255,255,0.1)",
          background: "rgba(0,0,0,0.4)"
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 22 }}>🪪</span>
            <div>
              <div style={{ fontSize: 14, fontWeight: 900, color: curTheme.primary, letterSpacing: 1 }}>
                MAD SCIENTIST ID GENERATOR
              </div>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.6)" }}>
                Classified Laboratory Clearance • 3D Hologram Badge • WhatsApp Share
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: "rgba(255,255,255,0.1)", border: "none", borderRadius: "50%",
              width: 32, height: 32, color: "#fff", fontSize: 16, cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center"
            }}
          >✕</button>
        </div>

        {/* Content Body: 2 Columns */}
        <div style={{
          display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
          gap: 16, padding: "16px", overflowY: "auto"
        }}>
          {/* Column 1: Interactive 3D Hologram Card */}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: "rgba(255,255,255,0.5)", marginBottom: 8, letterSpacing: 0.5 }}>
              LIVE 3D HOLOGRAPHIC BADGE (MOVE / DRAG TO TILT)
            </div>

            {/* 3D Tilt Perspective Container */}
            <div
              onMouseMove={handleCardMove}
              onTouchMove={handleCardMove}
              onMouseLeave={handleCardLeave}
              onTouchEnd={handleCardLeave}
              style={{
                perspective: 1000,
                cursor: "grab",
                width: "100%", maxWidth: 320,
                aspectRatio: "840/1200",
                display: "flex", alignItems: "center", justifyContent: "center"
              }}
            >
              <div style={{
                width: "100%", height: "100%",
                borderRadius: 16,
                background: "linear-gradient(135deg, " + curTheme.bg1 + ", " + curTheme.bg2 + ")",
                border: "2px solid " + curTheme.border,
                boxShadow: "0 12px 30px rgba(0,0,0,0.8), 0 0 20px " + curTheme.primary + "55",
                transform: "rotateX(" + cardTilt.rx + "deg) rotateY(" + cardTilt.ry + "deg)",
                transition: "transform 0.1s ease-out",
                position: "relative", overflow: "hidden",
                display: "flex", flexDirection: "column", padding: "12px",
                color: "#fff"
              }}>
                {/* Holographic Laser Glare Layer */}
                <div style={{
                  position: "absolute", inset: 0, pointerEvents: "none",
                  background: "radial-gradient(circle at " + cardTilt.glx + "% " + cardTilt.gly + "%, rgba(255,255,255,0.35) 0%, rgba(0,229,255,0.15) 35%, transparent 70%)"
                }} />

                {/* Top Caution Stripe */}
                <div style={{
                  height: 6, borderRadius: 3, marginBottom: 8,
                  background: "repeating-linear-gradient(45deg, #ffd600, #ffd600 6px, #111 6px, #111 12px)"
                }} />

                {/* Badge Header & Chip */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 900, color: curTheme.primary, letterSpacing: 0.8 }}>DEPARTMENT OF CLASSIFIED SCIENCE</div>
                    <div style={{ fontSize: 11, color: "rgba(255,255,255,0.6)" }}>CLEARANCE: LEVEL 5 ⚡</div>
                  </div>
                  {/* Microchip Graphic */}
                  <div style={{
                    width: 30, height: 22, borderRadius: 4,
                    background: "linear-gradient(135deg, #ffe082, #ffb300)",
                    border: "1px solid #8d6e63", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1, padding: 2
                  }}>
                    <div style={{ background: "rgba(0,0,0,0.25)" }}></div>
                    <div style={{ background: "rgba(0,0,0,0.25)" }}></div>
                  </div>
                </div>

                {/* Avatar Box & Identity */}
                <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 10 }}>
                  <div style={{
                    width: 70, height: 74, borderRadius: 10,
                    background: "rgba(0,0,0,0.6)", border: "1.5px solid " + curTheme.primary,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: 38, position: "relative"
                  }}>
                    {curAvatar.emoji}
                    <div style={{ position: "absolute", bottom: 2, fontSize: 11, color: "#00e676", fontWeight: 900 }}>ACTIVE</div>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", fontFamily: "monospace" }}>{licenseId}</div>
                    <div style={{ fontSize: 13, fontWeight: 900, color: "#fff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</div>
                    <div style={{ fontSize: 11, fontWeight: 800, color: curTheme.primary, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</div>
                    <div style={{ fontSize: 11, color: "rgba(255,255,255,0.7)", fontStyle: "italic", marginTop: 2 }}>"{curAvatar.quote}"</div>
                  </div>
                </div>

                {/* Stats Mini Grid */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5, marginBottom: 8 }}>
                  <div style={{ background: "rgba(0,0,0,0.4)", padding: "4px 6px", borderRadius: 6, border: "1px solid rgba(255,255,255,0.1)" }}>
                    <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>🧪 REACTIONS</div>
                    <div style={{ fontSize: 11, fontWeight: 900, color: curTheme.primary }}>{reactionsCount} / {RXN.length}</div>
                  </div>
                  <div style={{ background: "rgba(0,0,0,0.4)", padding: "4px 6px", borderRadius: 6, border: "1px solid rgba(255,255,255,0.1)" }}>
                    <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>💥 DETONATIONS</div>
                    <div style={{ fontSize: 11, fontWeight: 900, color: "#ff5722" }}>{explosionsCount} BOOMS</div>
                  </div>
                  <div style={{ background: "rgba(0,0,0,0.4)", padding: "4px 6px", borderRadius: 6, border: "1px solid rgba(255,255,255,0.1)" }}>
                    <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>🔥 CHEMLE STREAK</div>
                    <div style={{ fontSize: 11, fontWeight: 900, color: "#ffd600" }}>{chemleStreak} DAYS</div>
                  </div>
                  <div style={{ background: "rgba(0,0,0,0.4)", padding: "4px 6px", borderRadius: 6, border: "1px solid rgba(255,255,255,0.1)" }}>
                    <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>🏅 SCIENTIST RANK</div>
                    <div style={{ fontSize: 11, fontWeight: 900, color: "#00e676" }}>
                      {(function(){ var c = props.career || loadCareerState(); var r = getRankForXP(c.xp).current; return r.badge + " Lv" + r.level + " • " + c.xp + " XP"; })()}
                    </div>
                  </div>
                </div>

                {/* Bottom Barcode & Rubber Stamp */}
                <div style={{ marginTop: "auto", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ background: "#fff", padding: "2px 4px", borderRadius: 3 }}>
                    <div style={{ height: 18, width: 90, background: "repeating-linear-gradient(90deg,#000,#000 2px,#fff 2px,#fff 4px)" }} />
                  </div>
                  <div style={{
                    border: "1.5px solid " + (curTheme.stamp || "rgba(255,23,68,0.88)"),
                    color: curTheme.stamp || "#ff1744",
                    borderRadius: 4, padding: "2px 5px", fontSize: 11, fontWeight: 900,
                    transform: "rotate(-7deg)"
                  }}>
                    VOLATILE SYNTHESIS 🧪
                  </div>
                </div>

                {/* Bottom Caution Stripe */}
                <div style={{
                  height: 6, borderRadius: 3, marginTop: 8,
                  background: "repeating-linear-gradient(45deg, #ffd600, #ffd600 6px, #111 6px, #111 12px)"
                }} />
              </div>
            </div>

            {/* Action Buttons Below Card Preview */}
            <div style={{ display: "flex", flexDirection: "column", gap: 8, width: "100%", maxWidth: 320, marginTop: 14 }}>
              <button
                onClick={handleShareCard}
                style={{
                  padding: "12px 14px",
                  background: "linear-gradient(135deg, #00e676, #00b0ff)",
                  border: "none", borderRadius: 12, color: "#000",
                  fontSize: 13, fontWeight: 900, cursor: "pointer",
                  display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                  boxShadow: "0 4px 18px rgba(0,230,118,0.35)", fontFamily: "inherit"
                }}
              >
                <span style={{ fontSize: 18 }}>📲</span>
                SHARE TO WHATSAPP / STORIES (PNG)
              </button>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <button
                  onClick={handleDownloadPNG}
                  style={{
                    padding: "9px 10px",
                    background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.2)",
                    borderRadius: 10, color: "#fff", fontSize: 11, fontWeight: 800, cursor: "pointer",
                    display: "flex", alignItems: "center", justifyContent: "center", gap: 5, fontFamily: "inherit"
                  }}
                >
                  <span>💾</span> Save PNG
                </button>
                <button
                  onClick={handleCopyText}
                  style={{
                    padding: "9px 10px",
                    background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.2)",
                    borderRadius: 10, color: "#fff", fontSize: 11, fontWeight: 800, cursor: "pointer",
                    display: "flex", alignItems: "center", justifyContent: "center", gap: 5, fontFamily: "inherit"
                  }}
                >
                  <span>📋</span> Copy Text
                </button>
              </div>
            </div>
          </div>

          {/* Column 2: Customization Controls */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {/* Quick Randomizer Button */}
            <button
              onClick={handleRandomize}
              style={{
                padding: "10px 14px",
                background: "linear-gradient(135deg, rgba(255,215,0,0.18), rgba(255,109,0,0.18))",
                border: "1.5px solid rgba(255,215,0,0.6)", borderRadius: 12,
                color: "#ffd700", fontSize: 12, fontWeight: 900, cursor: "pointer",
                display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                fontFamily: "inherit"
              }}
            >
              <span style={{ fontSize: 18 }}>🎲</span>
              RANDOMIZE DESI / MEME SCIENTIST PROFILE
            </button>

            {/* Name Input */}
            <div>
              <label style={{ fontSize: 11, fontWeight: 800, color: "rgba(255,255,255,0.7)", display: "block", marginBottom: 4 }}>
                SCIENTIST NAME / ALIAS
              </label>
              <input
                type="text"
                value={name}
                maxLength={32}
                onChange={function(e){ setName(e.target.value); }}
                style={{
                  width: "100%", padding: "10px 12px",
                  background: "rgba(0,0,0,0.5)", border: "1.5px solid rgba(255,255,255,0.2)",
                  borderRadius: 8, color: "#fff", fontSize: 14, fontWeight: 700, fontFamily: "inherit"
                }}
              />
            </div>

            {/* Specialization Title Selector */}
            <div>
              <label style={{ fontSize: 11, fontWeight: 800, color: "rgba(255,255,255,0.7)", display: "block", marginBottom: 4 }}>
                SPECIALIZATION TITLE
              </label>
              <select
                value={title}
                onChange={function(e){ setTitle(e.target.value); playBeep("tick"); }}
                style={{
                  width: "100%", padding: "9px 10px",
                  background: "#080a14", border: "1.5px solid rgba(255,255,255,0.2)",
                  borderRadius: 8, color: "#fff", fontSize: 12, fontWeight: 700, fontFamily: "inherit"
                }}
              >
                {SCIENTIST_TITLES.map(function(t){
                  return <option key={t} value={t}>{t}</option>;
                })}
              </select>
            </div>

            {/* Avatar Picker (8 Choices) */}
            <div>
              <label style={{ fontSize: 11, fontWeight: 800, color: "rgba(255,255,255,0.7)", display: "block", marginBottom: 6 }}>
                CHOOSE AVATAR (8 ICONS)
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
                {SCIENTIST_AVATARS.map(function(a){
                  var isSel = a.id === avatarId;
                  return (
                    <button
                      key={a.id}
                      onClick={function(){ setAvatarId(a.id); playBeep("tick"); }}
                      style={{
                        padding: "8px 4px",
                        background: isSel ? "rgba(0,229,255,0.2)" : "rgba(255,255,255,0.05)",
                        border: isSel ? "1.5px solid #00e5ff" : "1px solid rgba(255,255,255,0.12)",
                        borderRadius: 8, cursor: "pointer", display: "flex", flexDirection: "column",
                        alignItems: "center", gap: 3
                      }}
                    >
                      <span style={{ fontSize: 24 }}>{a.emoji}</span>
                      <span style={{ fontSize: 11, color: isSel ? "#00e5ff" : "rgba(255,255,255,0.7)", fontWeight: 800 }}>{a.name.split(" ")[0]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Theme Picker (5 Cyber Themes) */}
            <div>
              <label style={{ fontSize: 11, fontWeight: 800, color: "rgba(255,255,255,0.7)", display: "block", marginBottom: 6 }}>
                HOLOGRAPHIC BADGE THEME
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(90px, 1fr))", gap: 6 }}>
                {SCIENTIST_THEMES.map(function(t){
                  var isSel = t.id === themeId;
                  return (
                    <button
                      key={t.id}
                      onClick={function(){ setThemeId(t.id); playBeep("tick"); }}
                      style={{
                        padding: "7px 6px",
                        background: isSel ? (t.primary + "26") : "rgba(255,255,255,0.05)",
                        border: isSel ? ("1.5px solid " + t.primary) : "1px solid rgba(255,255,255,0.12)",
                        borderRadius: 8, cursor: "pointer", color: isSel ? t.primary : "#fff",
                        fontSize: 11, fontWeight: 900, fontFamily: "inherit"
                      }}
                    >
                      {t.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Signature Element Selector */}
            <div>
              <label style={{ fontSize: 11, fontWeight: 800, color: "rgba(255,255,255,0.7)", display: "block", marginBottom: 4 }}>
                SIGNATURE CORE ELEMENT
              </label>
              <select
                value={elemSym}
                onChange={function(e){ setElemSym(e.target.value); playBeep("tick"); }}
                style={{
                  width: "100%", padding: "9px 10px",
                  background: "#080a14", border: "1.5px solid rgba(255,255,255,0.2)",
                  borderRadius: 8, color: "#fff", fontSize: 12, fontWeight: 700, fontFamily: "inherit"
                }}
              >
                {POPULAR_CORE_ELEMENTS.map(function(el){
                  return <option key={el.sym} value={el.sym}>[{el.z}] {el.sym} - {el.name} ({el.cat})</option>;
                })}
              </select>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}


function ChemleView(props) {
  var T = props.T || themeStyles("dark");
  var onOpenPeriodic = props.onOpenPeriodic || function(){};

  var dayNumber = useMemo(function() { return getChemleDayNumber(); }, []);
  var dailyTarget = useMemo(function() { return getDailyChemleElement(dayNumber); }, [dayNumber]);

  var [mode, setMode] = useState("daily"); // "daily" or "practice"
  var [practiceTarget, setPracticeTarget] = useState(function() {
    var c = EL.filter(function(e) { return e.n <= 92; });
    return c[Math.floor(Math.random() * c.length)];
  });

  var target = mode === "daily" ? dailyTarget : practiceTarget;

  // Saved Daily State
  var dailyStorageKey = "labcraft_chemle_day_" + dayNumber;
  var [dailyGuesses, setDailyGuesses] = useState(function() {
    try {
      var s = localStorage.getItem(dailyStorageKey);
      return s ? JSON.parse(s) : [];
    } catch(e) { return []; }
  });

  var [practiceGuesses, setPracticeGuesses] = useState([]);

  var guesses = mode === "daily" ? dailyGuesses : practiceGuesses;
  var setGuesses = mode === "daily" ? setDailyGuesses : setPracticeGuesses;

  // Persistent Stats
  var [stats, setStats] = useState(loadChemleStats);

  useEffect(function() {
    if (mode === "daily") {
      try {
        localStorage.setItem(dailyStorageKey, JSON.stringify(dailyGuesses));
      } catch(e){}
    }
  }, [dailyGuesses, mode, dailyStorageKey]);

  useEffect(function() {
    try {
      localStorage.setItem("labcraft_chemle_stats", JSON.stringify(stats));
    } catch(e){}
  }, [stats]);

  var isWon = guesses.some(function(g) { return g.n === target.n; });
  var isLost = !isWon && guesses.length >= 6;
  var isGameOver = isWon || isLost;

  // Search input & autocomplete
  var [search, setSearch] = useState("");
  var [showStatsModal, setShowStatsModal] = useState(false);
  var [showRulesModal, setShowRulesModal] = useState(false);
  var [toast, setToast] = useState(null);
  var toastTimer = useRef(null);

  function triggerToast(msg) {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(function(){ setToast(null); }, 2500);
  }

  // Handle Guess Submission
  function submitGuess(el) {
    if (isGameOver || guesses.length >= 6) return;
    if (guesses.some(function(g){ return g.n === el.n; })) {
      triggerToast("Already guessed " + el.s + "!");
      return;
    }

    var next = guesses.concat([el]);
    setGuesses(next);
    setSearch("");

    if (next.length === 2) {
      preloadInterstitial();
    }

    var won = el.n === target.n;
    var lost = !won && next.length >= 6;

    if (won) {
      playBeep("achievement");
      playMoleCelebration();
      triggerHaptic("achievement");
      try { triggerConfettiBurst(); } catch(e){}

      if (mode === "daily") {
        var streakNow = stats.lastWonDay === dayNumber - 1 ? (stats.currentStreak || 0) + 1 : 1;
        if (props.awardXP) {
          props.awardXP(60 + Math.min(90, streakNow * 15), "chemle_day:" + dayNumber, "Daily Chemle Solved!");
        }
        setStats(function(prev) {
          var nextWon = prev.won + 1;
          var nextPlayed = prev.played + 1;
          var nextStreak = streakNow;
          var nextMax = Math.max(prev.maxStreak, nextStreak);
          var nextDist = { ...prev.dist };
          nextDist[next.length] = (nextDist[next.length] || 0) + 1;
          return { played: nextPlayed, won: nextWon, currentStreak: nextStreak, maxStreak: nextMax, dist: nextDist, lastWonDay: dayNumber };
        });
      }
    } else if (lost) {
      playBeep("explode");
      triggerHaptic("explode");
      if (mode === "daily") {
        setStats(function(prev) {
          return { ...prev, played: prev.played + 1, currentStreak: 0 };
        });
      }
    } else {
      playBeep("tick");
      triggerHaptic("tick");
    }
  }

  function startNewPractice() {
    maybeShowInterstitial(true);
    var c = EL.filter(function(e) { return e.n <= 92; });
    var nextTarget = c[Math.floor(Math.random() * c.length)];
    setPracticeTarget(nextTarget);
    setPracticeGuesses([]);
    setSearch("");
    playBeep("tick");
    triggerToast("New Mystery Element loaded! 🧪");
  }

  var filteredSuggestions = useMemo(function() {
    if (!search.trim()) return [];
    var s = search.toLowerCase().trim();
    return EL.filter(function(e) {
      if (guesses.some(function(g){ return g.n === e.n; })) return false;
      return e.name.toLowerCase().indexOf(s) !== -1 ||
             e.s.toLowerCase() === s ||
             e.s.toLowerCase().indexOf(s) === 0 ||
             String(e.n) === s;
    }).slice(0, 8);
  }, [search, guesses]);

  // Progressive Clues
  var targetBlock = getElementBlock(target);
  var targetState = getElementState(target);
  var targetMnemonic = getMnemonicForElement(target.n);

  return (
    <div style={{ padding: "10px 10px 90px", maxWidth: 500, margin: "0 auto" }}>
      
      {/* Toast Notification */}
      {toast && (
        <div style={{ position:"fixed",top:60,left:"50%",transform:"translateX(-50%)",background:"#00e676",color:"#000",padding:"6px 16px",borderRadius:20,fontSize:11,fontWeight:900,boxShadow:"0 4px 20px rgba(0,230,118,.45)",zIndex:10000,animation:"float 0.3s ease-out" }}>
          <span>✨</span> {toast}
        </div>
      )}

      {/* Header Bar */}
      <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8 }}>
        <div>
          <div style={{ display:"flex",alignItems:"center",gap:6 }}>
            <span style={{ fontSize:22 }}>🧪</span>
            <span style={{ fontSize:18,fontWeight:900,color:"#00e676",letterSpacing:1.5 }}>CHEMLE</span>
            <span style={{ fontSize:11,background:"linear-gradient(135deg,#00e676,#00b248)",color:"#000",padding:"1px 6px",borderRadius:10,fontWeight:900 }}>DAILY</span>
          </div>
          <div style={{ fontSize:11,color:T.textDim,marginTop:1 }}>
            {mode === "daily" ? "Daily Mystery Element #" + dayNumber : "Practice Mode • Unlimited"}
          </div>
        </div>
        <div style={{ display:"flex",gap:4 }}>
          <button onClick={function(){setShowRulesModal(true);playBeep("tick");}} title="How to play" style={{ background:T.surfaceAlt,border:"1px solid "+T.borderSoft,borderRadius:8,padding:"5px 8px",fontSize:11,fontWeight:800,color:T.textDim,cursor:"pointer" }}>❓</button>
          <button onClick={function(){setShowStatsModal(true);playBeep("tick");}} title="Stats" style={{ background:T.surfaceAlt,border:"1px solid "+T.borderSoft,borderRadius:8,padding:"5px 8px",fontSize:11,fontWeight:800,color:"#ffd700",cursor:"pointer" }}>📊</button>
        </div>
      </div>

      {/* Mode Switcher Pills */}
      <div style={{ display:"flex",background:T.surfaceAlt,padding:3,borderRadius:10,gap:4,marginBottom:10,border:"1px solid "+T.borderSoft }}>
        <button
          onClick={function(){setMode("daily");playBeep("tick");}}
          style={{ flex:1,padding:"6px 0",borderRadius:8,border:"none",fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit",background:mode==="daily"?"linear-gradient(135deg,#00e676,#00b248)":"transparent",color:mode==="daily"?"#000":T.textDim }}
        >
          📅 Daily Puzzle (#{dayNumber})
        </button>
        <button
          onClick={function(){setMode("practice");playBeep("tick");}}
          style={{ flex:1,padding:"6px 0",borderRadius:8,border:"none",fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit",background:mode==="practice"?"linear-gradient(135deg,#40c4ff,#0091ea)":"transparent",color:mode==="practice"?"#000":T.textDim }}
        >
          ⚡ Practice (Unlimited)
        </button>
      </div>

      {/* Guesses Progress Indicators */}
      <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10,background:T.isLight?"#f5f5f5":"#111622",padding:"6px 12px",borderRadius:8,border:"1px solid "+T.borderSoft }}>
        <div style={{ fontSize:11,fontWeight:800,color:T.text }}>
          Attempts: <span style={{ color:isWon?"#00e676":guesses.length>=5?"#ff5252":"#40c4ff" }}>{guesses.length}</span> / 6
        </div>
        <div style={{ display:"flex",gap:4 }}>
          {[0,1,2,3,4,5].map(function(idx) {
            var filled = idx < guesses.length;
            var isCorrect = filled && guesses[idx].n === target.n;
            return (
              <div
                key={idx}
                style={{
                  width:12,height:12,borderRadius:"50%",
                  background:isCorrect?"#00e676":filled?"#ff9100":T.surfaceAlt,
                  border:"1px solid "+(filled?(isCorrect?"#00e676":"#ff9100"):T.borderSoft)
                }}
              />
            );
          })}
        </div>
      </div>

      {/* Comparison Grid Table */}
      <div style={{ background:T.surfaceAlt,borderRadius:12,padding:6,border:"1px solid "+T.headerBorder,marginBottom:10,overflowX:"auto" }}>
        <div style={{ display:"grid",gridTemplateColumns:"1.2fr 1fr 1fr 1fr 1fr 1.3fr",gap:4,minWidth:340,textAlign:"center",fontSize:11,fontWeight:900,color:T.textDim,letterSpacing:0.5,marginBottom:4,paddingBottom:4,borderBottom:"1px solid "+T.borderSoft }}>
          <div>ELEMENT</div>
          <div>ATOMIC #</div>
          <div>PERIOD</div>
          <div>GROUP</div>
          <div>BLOCK</div>
          <div>CATEGORY</div>
        </div>

        {/* Existing Guesses */}
        {guesses.map(function(g, idx) {
          var isMatchZ = g.n === target.n;
          var isMatchRow = g.row === target.row;
          var isMatchCol = g.col === target.col;
          var gBlock = getElementBlock(g);
          var isMatchBlock = gBlock === targetBlock;
          var isMatchCat = g.cat === target.cat;

          var zClose = Math.abs(g.n - target.n) <= 5;
          var rowClose = Math.abs(g.row - target.row) <= 1;
          var colClose = Math.abs(g.col - target.col) <= 2;
          var isGMetal = g.cat.indexOf("Metal") !== -1;
          var isTMetal = target.cat.indexOf("Metal") !== -1;
          var catClose = !isMatchCat && (isGMetal === isTMetal);

          function cellBg(match, close) {
            if (match) return "rgba(0,230,118,.25)";
            if (close) return "rgba(255,215,0,.22)";
            return "rgba(255,255,255,.05)";
          }
          function cellBorder(match, close) {
            if (match) return "#00e676";
            if (close) return "#ffd700";
            return T.borderSoft;
          }
          function cellColor(match, close) {
            if (match) return "#00e676";
            if (close) return "#ffd700";
            return T.text;
          }

          return (
            <div key={idx} style={{ display:"grid",gridTemplateColumns:"1.2fr 1fr 1fr 1fr 1fr 1.3fr",gap:4,minWidth:340,textAlign:"center",marginBottom:4,fontSize:11,fontWeight:800 }}>
              
              {/* 1. Element Card */}
              <div style={{ background:isMatchZ?"rgba(0,230,118,.25)":T.isLight?"#eee":"#181e2b",border:"1.5px solid "+(isMatchZ?"#00e676":T.borderSoft),borderRadius:6,padding:"4px 2px",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center" }}>
                <span style={{ fontSize:11,fontWeight:900,color:isMatchZ?"#00e676":CC[g.cat]||T.text }}>{g.s}</span>
                <span style={{ fontSize:11,color:T.textDim,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",maxWidth:50 }}>{g.name}</span>
              </div>

              {/* 2. Atomic # */}
              <div style={{ background:cellBg(isMatchZ, zClose),border:"1.5px solid "+cellBorder(isMatchZ, zClose),borderRadius:6,padding:"4px 2px",display:"flex",alignItems:"center",justifyContent:"center",gap:2,color:cellColor(isMatchZ, zClose) }}>
                <span>{g.n}</span>
                {!isMatchZ && <span>{g.n < target.n ? "⬆️" : "⬇️"}</span>}
              </div>

              {/* 3. Period (Row) */}
              <div style={{ background:cellBg(isMatchRow, rowClose),border:"1.5px solid "+cellBorder(isMatchRow, rowClose),borderRadius:6,padding:"4px 2px",display:"flex",alignItems:"center",justifyContent:"center",gap:2,color:cellColor(isMatchRow, rowClose) }}>
                <span>{g.row}</span>
                {!isMatchRow && <span>{g.row < target.row ? "⬆️" : "⬇️"}</span>}
              </div>

              {/* 4. Group (Col) */}
              <div style={{ background:cellBg(isMatchCol, colClose),border:"1.5px solid "+cellBorder(isMatchCol, colClose),borderRadius:6,padding:"4px 2px",display:"flex",alignItems:"center",justifyContent:"center",gap:2,color:cellColor(isMatchCol, colClose) }}>
                <span>{g.col}</span>
                {!isMatchCol && <span>{g.col < target.col ? "⬆️" : "⬇️"}</span>}
              </div>

              {/* 5. Block */}
              <div style={{ background:cellBg(isMatchBlock, false),border:"1.5px solid "+cellBorder(isMatchBlock, false),borderRadius:6,padding:"4px 2px",display:"flex",alignItems:"center",justifyContent:"center",color:cellColor(isMatchBlock, false),fontSize:11 }}>
                <span>{gBlock.replace("-block","")}</span>
              </div>

              {/* 6. Category */}
              <div style={{ background:cellBg(isMatchCat, catClose),border:"1.5px solid "+cellBorder(isMatchCat, catClose),borderRadius:6,padding:"4px 2px",display:"flex",alignItems:"center",justifyContent:"center",color:cellColor(isMatchCat, catClose),fontSize:11,lineHeight:1.1 }}>
                <span>{g.cat.replace("Transition","Trans.").replace("Post-Transition","Post-Tr.")}</span>
              </div>

            </div>
          );
        })}

        {/* Empty Placeholder Rows */}
        {Array.from({ length: Math.max(0, 6 - guesses.length) }).map(function(_, i) {
          return (
            <div key={"empty_"+i} style={{ display:"grid",gridTemplateColumns:"1.2fr 1fr 1fr 1fr 1fr 1.3fr",gap:4,minWidth:340,textAlign:"center",marginBottom:4,opacity:0.35 }}>
              <div style={{ background:T.surfaceAlt,border:"1px dashed "+T.borderSoft,borderRadius:6,height:32 }}/>
              <div style={{ background:T.surfaceAlt,border:"1px dashed "+T.borderSoft,borderRadius:6,height:32 }}/>
              <div style={{ background:T.surfaceAlt,border:"1px dashed "+T.borderSoft,borderRadius:6,height:32 }}/>
              <div style={{ background:T.surfaceAlt,border:"1px dashed "+T.borderSoft,borderRadius:6,height:32 }}/>
              <div style={{ background:T.surfaceAlt,border:"1px dashed "+T.borderSoft,borderRadius:6,height:32 }}/>
              <div style={{ background:T.surfaceAlt,border:"1px dashed "+T.borderSoft,borderRadius:6,height:32 }}/>
            </div>
          );
        })}
      </div>

      {/* Input Section (if game still active) */}
      {!isGameOver && (
        <div style={{ position:"relative",marginBottom:12 }}>
          <div style={{ display:"flex",gap:4 }}>
            <input
              value={search}
              onChange={function(e){ setSearch(e.target.value); }}
              placeholder="Search & guess element (e.g. Fe, Iron, Gold, 26)..."
              style={{ flex:1,padding:"10px 12px",borderRadius:8,border:"1.5px solid "+(search?"#00e676":T.headerBorder),background:T.surfaceAlt,color:T.text,fontSize:13,fontFamily:"inherit",outline:"none" }}
            />
            {search && (
              <button aria-label="Close" onClick={function(){setSearch("");}} style={{ background:T.surfaceAlt,border:"1px solid "+T.borderSoft,borderRadius:8,padding:"0 10px",color:T.textDim,cursor:"pointer" }}>✕</button>
            )}
          </div>

          {/* Autocomplete Dropdown */}
          {filteredSuggestions.length > 0 && (
            <div style={{ position:"absolute",top:"100%",left:0,right:0,background:T.isLight?"#fff":"#131826",border:"1.5px solid #00e676",borderRadius:8,marginTop:4,boxShadow:"0 8px 24px rgba(0,0,0,.5)",zIndex:100,maxHeight:210,overflowY:"auto" }}>
              {filteredSuggestions.map(function(el) {
                return (
                  <div
                    key={el.n}
                    onClick={function(){ submitGuess(el); }}
                    style={{ padding:"8px 12px",display:"flex",alignItems:"center",justifyContent:"space-between",borderBottom:"1px solid "+T.borderSoft,cursor:"pointer",transition:"background 0.2s" }}
                    onMouseEnter={function(e){ e.currentTarget.style.background = "rgba(0,230,118,.12)"; }}
                    onMouseLeave={function(e){ e.currentTarget.style.background = "transparent"; }}
                  >
                    <div style={{ display:"flex",alignItems:"center",gap:8 }}>
                      <span style={{ fontSize:13,fontWeight:900,color:CC[el.cat]||"#00e676" }}>{el.s}</span>
                      <span style={{ fontSize:12,fontWeight:700,color:T.text }}>{el.name}</span>
                      <span style={{ fontSize:11,color:T.textDim }}>#{el.n}</span>
                    </div>
                    <span style={{ fontSize:11,background:T.surfaceAlt,padding:"2px 6px",borderRadius:4,color:T.textDim }}>
                      {el.cat}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Quick Element Pills for fast mobile testing */}
          {!search && guesses.length < 3 && (
            <div style={{ display:"flex",gap:4,marginTop:6,overflowX:"auto",paddingBottom:2 }}>
              <span style={{ fontSize:11,color:T.textDim,alignSelf:"center",whiteSpace:"nowrap" }}>Quick:</span>
              {[1, 6, 8, 11, 20, 26, 29, 47, 79, 82].map(function(num) {
                var el = EL.find(function(e){ return e.n === num; });
                if (!el || guesses.some(function(g){ return g.n === num; })) return null;
                return (
                  <button
                    key={num}
                    onClick={function(){ submitGuess(el); }}
                    style={{ padding:"3px 7px",borderRadius:6,border:"1px solid "+T.borderSoft,background:T.surfaceAlt,color:T.text,fontSize:11,fontWeight:700,cursor:"pointer",fontFamily:"inherit",whiteSpace:"nowrap" }}
                  >
                    {el.s} (#{el.n})
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Progressive Clues Box */}
      <div style={{ background:T.surfaceAlt,border:"1px solid "+T.borderSoft,borderRadius:10,padding:10,marginBottom:12 }}>
        <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6 }}>
          <div style={{ fontSize:11,fontWeight:900,color: T.isLight ? "#b45309" : "#ffd700",display:"flex",alignItems:"center",gap:4 }}>
            <span>💡</span>
            <span>UNLOCKED CLUES (Periodic Hints)</span>
          </div>
          <div style={{ fontSize:11,color:T.textDim }}>
            {guesses.length}/4 Unlocked
          </div>
        </div>

        {guesses.length === 0 ? (
          <div style={{ fontSize:11,color:T.textDim,fontStyle:"italic" }}>
            Make your first guess to unlock progressive clues about today's mystery element!
          </div>
        ) : (
          <div style={{ display:"flex",flexDirection:"column",gap:6 }}>
            {guesses.length >= 1 && (
              <div style={{ fontSize:11,color:T.text,background:"rgba(64,196,255,.08)",borderLeft:"3px solid #40c4ff",padding:"4px 8px",borderRadius:4 }}>
                <strong>🔬 State & Density:</strong> At room temperature, this element is a <strong>{targetState}</strong>. Density: <strong>{target.d} g/cm³</strong>.
              </div>
            )}
            {guesses.length >= 2 && (
              <div style={{ fontSize:11,color:T.text,background:"rgba(0,230,118,.08)",borderLeft:"3px solid #00e676",padding:"4px 8px",borderRadius:4 }}>
                <strong>⏳ Discovery & History:</strong> {target.disc === -1 ? "Known since antiquity (ancient times)." : "Discovered in: " + target.disc} (Config: {target.config}).
              </div>
            )}
            {guesses.length >= 3 && (
              <div style={{ fontSize:11,color:T.text,background:"rgba(255,64,129,.08)",borderLeft:"3px solid #ff4081",padding:"4px 8px",borderRadius:4 }}>
                <strong>🧠 Mnemonic Clue:</strong> {targetMnemonic ? "Member of the '" + targetMnemonic.english + "' mnemonic series!" : "Located in Period " + target.row + "."}
              </div>
            )}
            {guesses.length >= 4 && (
              <div style={{ fontSize:11,color:T.text,background: T.isLight ? "rgba(245,158,11,.12)" : "rgba(255,215,0,.1)",borderLeft:"3px solid " + (T.isLight ? "#d97706" : "#ffd700"),padding:"4px 8px",borderRadius:4 }}>
                <strong>🌟 Key Fact:</strong> {target.fact}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Game Over Showcase & WhatsApp Share Card */}
      {isGameOver && (
        <div style={{ background:isWon?"linear-gradient(135deg,rgba(0,230,118,.12),rgba(64,196,255,.12))":"linear-gradient(135deg,rgba(255,23,68,.12),rgba(255,145,0,.12))",border:"2px solid "+(isWon?"#00e676":"#ff5252"),borderRadius:14,padding:14,marginBottom:14,textAlign:"center",boxShadow:"0 8px 32px rgba(0,0,0,.35)" }}>
          <div style={{ fontSize:42,marginBottom:4 }}>
            {isWon ? (guesses.length === 1 ? "🤯" : guesses.length <= 3 ? "🔥" : "🏆") : "💥"}
          </div>
          <div style={{ fontSize:17,fontWeight:900,color:isWon?"#00e676":"#ff5252",letterSpacing:1,marginBottom:2 }}>
            {isWon ? (guesses.length === 1 ? "GENIUS! 1-SHOT SOLVE!" : "YOU FOUND IT IN " + guesses.length + " GUESSES!") : "BETTER LUCK NEXT TIME!"}
          </div>
          <div style={{ fontSize:11,color:T.textDim,marginBottom:12 }}>
            The secret mystery element was:
          </div>

          {/* Secret Element Badge */}
          <div style={{ background:T.surfaceAlt,border:"2px solid "+(CC[target.cat]||"#00e676"),borderRadius:10,padding:10,maxWidth:260,margin:"0 auto 12px",display:"flex",alignItems:"center",gap:12,textAlign:"left" }}>
            <div style={{ width:48,height:48,borderRadius:8,background:(CC[target.cat]||"#00e676")+"22",border:"1.5px solid "+(CC[target.cat]||"#00e676"),display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center" }}>
              <span style={{ fontSize:18,fontWeight:900,color:CC[target.cat]||"#00e676" }}>{target.s}</span>
              <span style={{ fontSize:11,color:T.textDim }}>#{target.n}</span>
            </div>
            <div style={{ minWidth:0,flex:1 }}>
              <div style={{ fontSize:15,fontWeight:900,color:T.text }}>{target.name}</div>
              <div style={{ fontSize:11,color:CC[target.cat] }}>{target.cat} • {target.m} u</div>
            </div>
          </div>

          {/* 1-Click WhatsApp Emoji Share Button */}
          <button
            onClick={function(){
              var card = generateChemleShareCard(dayNumber, guesses, target, stats.currentStreak, isWon, mode === "practice");
              shareToSocial(card, "LabCraft CHEMLE #" + dayNumber);
              triggerToast("Copied Chemle Emoji Card! 🚀");
            }}
            style={{ width:"100%",padding:"12px 0",background:"linear-gradient(135deg,#25D366,#128C7E)",border:"none",borderRadius:10,color:"#fff",fontSize:13,fontWeight:900,cursor:"pointer",fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:8,marginBottom:8,boxShadow:"0 4px 16px rgba(37,211,102,.35)" }}
          >
            <span style={{ fontSize:18 }}>💬</span>
            <span>Share Emoji Score on WhatsApp</span>
          </button>

          {/* Secondary Actions */}
          <div style={{ display:"flex",gap:6 }}>
            {mode === "practice" ? (
              <button
                onClick={startNewPractice}
                style={{ flex:1,padding:"9px 0",background:T.surfaceAlt,border:"1px solid "+T.borderSoft,borderRadius:8,color:T.text,fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit" }}
              >
                🔄 Next Practice Element
              </button>
            ) : (
              <button
                onClick={function(){ setMode("practice"); startNewPractice(); }}
                style={{ flex:1,padding:"9px 0",background:"rgba(64,196,255,.15)",border:"1px solid rgba(64,196,255,.4)",borderRadius:8,color:"#40c4ff",fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit" }}
              >
                ⚡ Play Practice Mode
              </button>
            )}
            <button
              onClick={function(){ onOpenPeriodic(); }}
              style={{ flex:1,padding:"9px 0",background:T.surfaceAlt,border:"1px solid "+T.borderSoft,borderRadius:8,color:T.textDim,fontSize:11,fontWeight:700,cursor:"pointer",fontFamily:"inherit" }}
            >
              ⚛️ View in Periodic Table
            </button>
          </div>
        </div>
      )}

      {/* Rules Modal */}
      {showRulesModal && (
        <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,.85)",zIndex:1000,display:"flex",alignItems:"center",justifyContent:"center",padding:16 }} onClick={function(){setShowRulesModal(false);}}>
          <div onClick={function(e){e.stopPropagation();}} style={{ background:T.isLight?"#fff":"#0c101a",border:"2px solid #00e676",borderRadius:16,padding:16,maxWidth:380,width:"100%",maxHeight:"85vh",overflowY:"auto" }}>
            <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10 }}>
              <div style={{ fontSize:14,fontWeight:900,color:"#00e676",letterSpacing:1 }}>🧪 HOW TO PLAY CHEMLE</div>
              <button aria-label="Close" onClick={function(){setShowRulesModal(false);}} style={{ background:T.surfaceAlt,border:"none",borderRadius:6,width:26,height:26,color:T.textDim,fontSize:14,cursor:"pointer" }}>✕</button>
            </div>
            <div style={{ fontSize:12,color:T.text,lineHeight:1.5,display:"flex",flexDirection:"column",gap:8 }}>
              <div>Guess the <strong>Mystery Element</strong> in 6 attempts! Every guess reveals property clues:</div>
              <div style={{ background:T.surfaceAlt,padding:8,borderRadius:8 }}>
                <div>🟩 <strong>Green:</strong> Exact match!</div>
                <div>🟨 <strong>Yellow:</strong> Very close! (Atomic # within ±5, or adjacent period/group, or same metal family).</div>
                <div>⬆️ / ⬇️ <strong>Arrows:</strong> Mystery element is Higher or Lower!</div>
                <div>⬛ <strong>Dark:</strong> Not matching.</div>
              </div>
              <div>💡 <strong>Clues unlock with every guess</strong>: State, discovery year, electron configuration, desi mnemonic trick, and real-world fun facts!</div>
              <div>📅 A new Daily Mystery Element unlocks every midnight for everyone worldwide!</div>
            </div>
          </div>
        </div>
      )}

      {/* Stats Modal */}
      {showStatsModal && (
        <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,.85)",zIndex:1000,display:"flex",alignItems:"center",justifyContent:"center",padding:16 }} onClick={function(){setShowStatsModal(false);}}>
          <div onClick={function(e){e.stopPropagation();}} style={{ background:T.isLight?"#fff":"#0c101a",border:"2px solid #ffd700",borderRadius:16,padding:16,maxWidth:360,width:"100%" }}>
            <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12 }}>
              <div style={{ fontSize:14,fontWeight:900,color:"#ffd700",letterSpacing:1 }}>📊 CHEMLE STATISTICS</div>
              <button aria-label="Close" onClick={function(){setShowStatsModal(false);}} style={{ background:T.surfaceAlt,border:"none",borderRadius:6,width:26,height:26,color:T.textDim,fontSize:14,cursor:"pointer" }}>✕</button>
            </div>

            {/* Quick Stat Tiles */}
            <div style={{ display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:6,textAlign:"center",marginBottom:14 }}>
              <div style={{ background:T.surfaceAlt,borderRadius:8,padding:6 }}>
                <div style={{ fontSize:18,fontWeight:900,color:T.text }}>{stats.played}</div>
                <div style={{ fontSize:11,color:T.textDim }}>Played</div>
              </div>
              <div style={{ background:T.surfaceAlt,borderRadius:8,padding:6 }}>
                <div style={{ fontSize:18,fontWeight:900,color:"#00e676" }}>{stats.played > 0 ? Math.round((stats.won / stats.played) * 100) : 0}%</div>
                <div style={{ fontSize:11,color:T.textDim }}>Win %</div>
              </div>
              <div style={{ background:T.surfaceAlt,borderRadius:8,padding:6 }}>
                <div style={{ fontSize:18,fontWeight:900,color:"#ffd700" }}>{stats.currentStreak}</div>
                <div style={{ fontSize:11,color:T.textDim }}>Streak</div>
              </div>
              <div style={{ background:T.surfaceAlt,borderRadius:8,padding:6 }}>
                <div style={{ fontSize:18,fontWeight:900,color:"#ff4081" }}>{stats.maxStreak}</div>
                <div style={{ fontSize:11,color:T.textDim }}>Max</div>
              </div>
            </div>

            {/* Guess Distribution */}
            <div style={{ marginBottom:14 }}>
              <div style={{ fontSize:11,fontWeight:800,color:T.textDim,marginBottom:6 }}>GUESS DISTRIBUTION:</div>
              {[1, 2, 3, 4, 5, 6].map(function(num) {
                var count = stats.dist[num] || 0;
                var maxCount = Math.max(1, Math.max.apply(null, Object.values(stats.dist)));
                var pct = Math.round((count / maxCount) * 100);
                return (
                  <div key={num} style={{ display:"flex",alignItems:"center",gap:6,marginBottom:3,fontSize:11 }}>
                    <span style={{ width:12,color:T.textDim,fontWeight:800 }}>{num}</span>
                    <div style={{ flex:1,height:14,background:T.surfaceAlt,borderRadius:4,overflow:"hidden" }}>
                      <div style={{ height:"100%",width:Math.max(8, pct)+"%",background:count>0?"linear-gradient(90deg,#00e676,#00b248)":"#333",borderRadius:4,display:"flex",alignItems:"center",justifyContent:"flex-end",paddingRight:4,color:"#000",fontWeight:900,fontSize:11 }}>
                        {count > 0 ? count : ""}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              onClick={function(){
                var shareStatsMsg = "📊 My LabCraft CHEMLE Stats! 🧪\n" +
                  "Played: " + stats.played + " | Win Rate: " + (stats.played>0?Math.round((stats.won/stats.played)*100):0) + "%\n" +
                  "🔥 Current Streak: " + stats.currentStreak + " | Max Streak: " + stats.maxStreak + "\n\n" +
                  "Can you beat my streak? Download LabCraft: https://play.google.com/store/apps/details?id=com.royals.labcraft";
                shareToSocial(shareStatsMsg, "LabCraft CHEMLE Stats");
                triggerToast("Stats copied for WhatsApp! 🚀");
              }}
              style={{ width:"100%",padding:10,borderRadius:8,background:"linear-gradient(135deg,#00e676,#00b248)",border:"none",color:"#000",fontSize:12,fontWeight:900,cursor:"pointer",fontFamily:"inherit" }}
            >
              📤 Share Stats on WhatsApp
            </button>
          </div>
        </div>
      )}

    </div>
  );
}


/* ═══ SHARE DISCOVERY ═══ */
function shareReaction(rxn) {
  try { triggerHaptic("tick"); } catch(e){}
  var text = "⚗️ Lab Craft Chemical Discovery!\n" +
    "💥 " + rxn.name + " (" + rxn.score + " pts)\n" +
    "🧪 Equation: " + rxn.eq + "\n" +
    "💡 Fact: " + rxn.fact + "\n\n" +
    "Play Lab Craft: Chemical Laboratory Game!";

  shareToSocial(text, "Lab Craft: " + rxn.name);
}

/* ═══ REACTION DETAIL INSPECTOR MODAL ═══ */
function ReactionModal(props) {
  var rxn = props.rxn;
  var T = props.T;
  var onClose = props.onClose;
  if (!rxn) return null;

  return (
    <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,.88)",zIndex:150,display:"flex",alignItems:"center",justifyContent:"center",padding:16 }} onClick={onClose}>
      <div onClick={function(e){e.stopPropagation()}} style={{ background:T.isLight?"#fff":"#0c101a",border:"2px solid "+(rxn.color||"#00e676"),borderRadius:16,padding:18,maxWidth:380,width:"100%",maxHeight:"88vh",overflowY:"auto" }}>
        <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10 }}>
          <div style={{ display:"flex",alignItems:"center",gap:8 }}>
            <div style={{ width:36,height:36,borderRadius:"50%",background:"linear-gradient(135deg,#00e676,#00c853)",display:"flex",alignItems:"center",justifyContent:"center",fontWeight:900,color:"#000",fontSize:15 }}>{rxn.score}</div>
            <div>
              <h2 style={{ fontSize:15,fontWeight:800,margin:0,color:T.text }}>{rxn.name}</h2>
              <span style={{ fontSize:11,color:rxn.color,fontWeight:700 }}>{rxn.type.replace("_"," ").toUpperCase()}</span>
            </div>
          </div>
          <button onClick={onClose} style={{ background:T.surfaceAlt,border:"none",borderRadius:8,width:28,height:28,color:T.textDim,fontSize:17,cursor:"pointer" }}>X</button>
        </div>

        <div style={{ background:"rgba(0,230,118,.05)",border:"1px solid rgba(0,230,118,.15)",borderRadius:8,padding:8,marginBottom:8 }}>
          <div style={{ fontSize:11,color:"#00e676",fontWeight:700 }}>EQUATION</div>
          <div style={{ fontSize:13,color:T.isLight?"#2e7d32":"#a5d6a7",marginTop:2 }}>{rxn.eq}</div>
        </div>

        {(function() {
          var prods = parseProducts(rxn.eq);
          if (!prods.length) return null;
          return (
            <div style={{ background:T.surfaceAlt,border:"1px solid "+T.borderSoft,borderRadius:8,padding:8,marginBottom:8 }}>
              <div style={{ fontSize:11,color:"#40c4ff",fontWeight:700,marginBottom:4 }}>MOLECULAR STRUCTURE</div>
              <div style={{ display:"flex",justifyContent:"center",gap:12,flexWrap:"wrap" }}>
                {prods.slice(0,3).map(function(p,i) { return <MoleculeView key={i} molKey={p} T={T}/>; })}
              </div>
            </div>
          );
        })()}

        <div style={{ display:"flex",gap:4,marginBottom:8 }}>
          <div style={{ flex:1,background:T.surfaceAlt,borderRadius:6,padding:6,textAlign:"center" }}>
            <div style={{ fontSize:14 }}>{rxn.temp==="exo"?"🔥":rxn.temp==="endo"?"❄️":"--"}</div>
            <div style={{ fontSize:11,fontWeight:700,color:rxn.temp==="exo"?"#ff6a00":rxn.temp==="endo"?"#00bcd4":T.textMute }}>{rxn.temp==="exo"?"EXOTHERMIC":rxn.temp==="endo"?"ENDOTHERMIC":"NEUTRAL"}</div>
          </div>
          <div style={{ flex:1,background:T.surfaceAlt,borderRadius:6,padding:6,textAlign:"center" }}>
            <div style={{ fontSize:12,color:scol(rxn.speed),fontWeight:700 }}>{sdots(rxn.speed)}</div>
            <div style={{ fontSize:11,fontWeight:700,color:scol(rxn.speed),marginTop:1 }}>{rxn.speed.toUpperCase()}</div>
          </div>
        </div>

        {rxn.pH !== null && (
          <div style={{ background:T.surfaceAlt,borderRadius:6,padding:6,marginBottom:8 }}>
            <div style={{ height:6,borderRadius:3,background:"linear-gradient(90deg,#ff1744,#ff5722,#ffab00,#cddc39,#76ff03,#00e5ff,#2979ff,#7c4dff)",position:"relative" }}>
              <div style={{ position:"absolute",left:(rxn.pH/14*100)+"%",top:-2,transform:"translateX(-50%)",width:6,height:10,borderRadius:3,border:"2px solid #fff",background:pHColor(rxn.pH) }} />
            </div>
            <div style={{ fontSize:11,color:pHColor(rxn.pH),fontWeight:700,marginTop:3 }}>pH {rxn.pH} - {pHLabel(rxn.pH)}</div>
          </div>
        )}

        <div style={{ marginBottom:8 }}>
          <div style={{ fontSize:11,fontWeight:700,color:"#90caf9" }}>WHAT HAPPENED?</div>
          <p style={{ fontSize:12,color:T.text,lineHeight:1.4,marginTop:2 }}>{rxn.explain}</p>
        </div>

        <div style={{ background:"rgba(255,215,0,.05)",border:"1px solid rgba(255,215,0,.15)",borderRadius:6,padding:7,marginBottom:8 }}>
          <div style={{ fontSize:11,color:"#ffd700",fontWeight:700 }}>FUN FACT</div>
          <p style={{ fontSize:11,color:T.text,lineHeight:1.4,margin:"2px 0 0" }}>{rxn.fact}</p>
        </div>

        {rxn.safety && (
          <div style={{ background:"rgba(255,183,77,.05)",border:"1px solid rgba(255,183,77,.15)",borderRadius:6,padding:7,marginBottom:8 }}>
            <div style={{ fontSize:11,color:"#ffb74d",fontWeight:700 }}>SAFETY PRECAUTION</div>
            <p style={{ fontSize:11,color:T.text,lineHeight:1.3,margin:"2px 0 0" }}>{rxn.safety}</p>
          </div>
        )}

        <div style={{ display:"flex",gap:6,marginTop:8 }}>
          <button onClick={function(){shareReaction(rxn)}} style={{ flex:1,padding:8,borderRadius:6,background:"rgba(0,230,118,.15)",border:"1px solid #00e676",color:"#00e676",fontSize:12,fontWeight:800,cursor:"pointer",fontFamily:"inherit" }}>📤 Share Discovery</button>
          <button onClick={onClose} style={{ padding:"8px 16px",borderRadius:6,background:T.surfaceAlt,border:"1px solid "+T.borderSoft,color:T.textDim,fontSize:12,fontWeight:700,cursor:"pointer",fontFamily:"inherit" }}>Close</button>
        </div>
      </div>
    </div>
  );
}

/* ═══ DAILY CHEMISTRY SPOTLIGHT ═══ */
function getDailySpotlight() {
  var dayIdx = Math.floor(Date.now() / 86400000);
  var el = (typeof EL !== "undefined" && EL && EL.length) ? EL[dayIdx % EL.length] : null;
  var quest = (typeof CHALLENGES !== "undefined" && CHALLENGES && CHALLENGES.length) ? CHALLENGES[dayIdx % CHALLENGES.length] : null;
  var dateStr = new Date().toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return { dayIdx: dayIdx, element: el, quest: quest, dateStr: dateStr };
}

function DailySpotlightBanner(props) {
  var T = props.T;
  var spotlight = getDailySpotlight();
  var el = spotlight.element;
  var q = spotlight.quest;
  var isQuestDone = (props.cDone || []).indexOf(q ? q.id : "") !== -1;
  var [showElModal, setShowElModal] = useState(false);

  if (!el || !q) return null;

  return (
    <div style={{ margin:"8px 14px 6px",padding:"10px 12px",borderRadius:12,background:T.isLight?"linear-gradient(135deg,rgba(0,230,118,.12),rgba(64,196,255,.08))":"linear-gradient(135deg,rgba(0,230,118,.09),rgba(64,196,255,.05))",border:"1px solid "+(T.isLight?"rgba(0,230,118,.35)":"rgba(0,230,118,.25)"),boxShadow:"0 2px 8px rgba(0,0,0,.15)" }}>
      <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:6 }}>
        <div style={{ display:"flex",alignItems:"center",gap:6 }}>
          <span style={{ fontSize:14 }}>✨</span>
          <span style={{ fontSize:11,fontWeight:900,letterSpacing:1,color:"#00e676" }}>DAILY SPOTLIGHT • {spotlight.dateStr.toUpperCase()}</span>
        </div>
        <span style={{ fontSize:11,padding:"2px 6px",borderRadius:10,background:T.surfaceAlt,color:T.textDim,border:"1px solid "+T.borderSoft,fontWeight:700 }}>24H RESET</span>
      </div>

      <div style={{ display:"flex",gap:8,alignItems:"stretch" }}>
        {/* Element of the Day */}
        <div onClick={function(){setShowElModal(true)}} style={{ flex:1.1,background:T.surfaceAlt,borderRadius:8,padding:"8px 10px",border:"1px solid "+(CC[el.cat]||"#444")+"55",cursor:"pointer",display:"flex",alignItems:"center",gap:8 }}>
          <div style={{ width:36,height:36,borderRadius:8,background:(CC[el.cat]||"#444")+"25",border:"1.5px solid "+(CC[el.cat]||"#444"),display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",flexShrink:0 }}>
            <span style={{ fontSize:11,opacity:0.7,color:CC[el.cat],lineHeight:1 }}>{el.n}</span>
            <span style={{ fontSize:13,fontWeight:900,color:CC[el.cat],lineHeight:1 }}>{el.s}</span>
          </div>
          <div style={{ minWidth:0,flex:1 }}>
            <div style={{ fontSize:11,color:T.textDim,fontWeight:700 }}>TODAY'S ELEMENT</div>
            <div style={{ fontSize:12,fontWeight:800,color:T.text,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis" }}>{el.name}</div>
            <div style={{ fontSize:11,color:CC[el.cat],fontWeight:700 }}>View Bohr Atom ⚛️</div>
          </div>
        </div>

        {/* Daily Quest */}
        <div style={{ flex:1.1,background:T.surfaceAlt,borderRadius:8,padding:"8px 10px",border:"1px solid "+(isQuestDone?"rgba(0,230,118,.4)":"rgba(255,215,0,.3)"),display:"flex",flexDirection:"column",justifyContent:"center" }}>
          <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:2 }}>
            <span style={{ fontSize:11,color:isQuestDone?"#00e676":"#ffd700",fontWeight:800 }}>🎯 DAILY QUEST</span>
            {isQuestDone && <span style={{ fontSize:11,color:"#00e676",fontWeight:900 }}>DONE ✓</span>}
          </div>
          <div style={{ fontSize:11,fontWeight:700,color:T.text,lineHeight:1.3,overflow:"hidden",textOverflow:"ellipsis",display:"-webkit-box",WebkitLineClamp:2,WebkitBoxOrient:"vertical" }}>
            {q.text}
          </div>
        </div>
      </div>

      {showElModal && (
        <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,.85)",zIndex:1000,display:"flex",alignItems:"center",justifyContent:"center",padding:20 }} onClick={function(){setShowElModal(false)}}>
          <div onClick={function(e){e.stopPropagation()}} style={{ background:T.isLight?"#fff":"#0d1117",border:"2px solid "+(CC[el.cat]||"#444"),borderRadius:16,padding:20,maxWidth:340,width:"100%",maxHeight:"80vh",overflowY:"auto" }}>
            <div style={{ display:"flex",justifyContent:"space-between",marginBottom:12 }}>
              <div>
                <span style={{ fontSize:14,color:T.textDim }}>#{el.n} • Element of the Day</span>
                <h2 style={{ fontSize:26,fontWeight:900,margin:"2px 0",color:CC[el.cat] }}>{el.s}</h2>
                <h3 style={{ fontSize:16,fontWeight:600,margin:0,color:T.text }}>{el.name}</h3>
                <div style={{ fontSize:11,padding:"2px 7px",borderRadius:4,display:"inline-block",marginTop:4,background:(CC[el.cat]||"#666")+"22",color:CC[el.cat],border:"1px solid "+(CC[el.cat]||"#666")+"44" }}>{el.cat}</div>
              </div>
              <button aria-label="Close" onClick={function(){setShowElModal(false)}} style={{ background:T.surfaceAlt,border:"none",borderRadius:8,width:28,height:28,color:T.textDim,fontSize:17,cursor:"pointer" }}>✕</button>
            </div>
            <BohrAtomView element={el} T={T} />
            <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:5,marginBottom:10 }}>
              {[["Mass",el.m+" u"],["Config",el.config],["Density",el.d+" g/cm³"],["MP",el.mp!=null&&el.mp!==-1?el.mp+"°C":"?"]].map(function(pair,i) {
                return <div key={i} style={{ background:T.surfaceAlt,borderRadius:5,padding:"5px 7px" }}>
                  <div style={{ fontSize:11,color:T.textDim,fontWeight:700 }}>{pair[0]}</div>
                  <div style={{ fontSize:13,color:T.text,fontWeight:600 }}>{pair[1]}</div>
                </div>;
              })}
            </div>
            <div style={{ background: T.isLight ? "rgba(245,158,11,.1)" : "rgba(255,215,0,.06)", border:"1px solid " + (T.isLight ? "rgba(217,119,6,.3)" : "rgba(255,215,0,.18)"), borderRadius:7, padding:8 }}>
              <div style={{ fontSize:11, color: T.isLight ? "#92400e" : "#ffd700", fontWeight:700, marginBottom:2 }}>FUN FACT</div>
              <p style={{ fontSize:13,color:T.text,lineHeight:1.5,margin:0 }}>{el.fact}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══ LEVEL-UP CELEBRATION MODAL ═══ */
function LevelUpModal(props) {
  var info = props.levelUpInfo;
  var T = props.T || themeStyles("dark");
  if (!info) return null;
  var rank = info.newRank;
  var oldRank = info.oldRank;

  return (
    <div onClick={props.onClose} style={{ position:"fixed",inset:0,zIndex:10020,background:"rgba(3,5,14,0.88)",backdropFilter:"blur(10px)",display:"flex",alignItems:"center",justifyContent:"center",padding:16 }}>
      <div onClick={function(e){e.stopPropagation();}} style={{ width:"100%",maxWidth:370,borderRadius:20,padding:22,background:T.isLight?"#ffffff":"#0b101e",border:"2px solid "+rank.color,boxShadow:"0 16px 48px "+rank.color+"44",textAlign:"center",animation:"popIn 0.35s cubic-bezier(0.22,1,0.36,1)" }}>
        <div style={{ fontSize:11,fontWeight:900,letterSpacing:1.6,color:rank.color,marginBottom:8 }}>🎉 RANK PROMOTION UNLOCKED</div>
        <div style={{ width:76,height:76,margin:"0 auto 12px",borderRadius:"50%",background:rank.bg,border:"2.5px solid "+rank.color,display:"flex",alignItems:"center",justifyContent:"center",fontSize:40,boxShadow:"0 0 28px "+rank.color+"55" }}>
          {rank.badge}
        </div>
        <div style={{ fontSize:12,color:T.textDim,marginBottom:4 }}>
          Lv {oldRank.level}: {oldRank.title} ➔ <strong style={{ color:rank.color }}>Lv {rank.level}</strong>
        </div>
        <h2 style={{ fontSize:22,fontWeight:900,margin:"0 0 6px",color:T.text }}>{rank.title}</h2>
        <div style={{ fontSize:12,color:T.textDim,marginBottom:16 }}>
          Total Career XP: <strong style={{ color:"#00e676" }}>{info.xp} XP</strong>
        </div>
        <div style={{ display:"flex",flexDirection:"column",gap:8 }}>
          <button
            onClick={function(){ props.onOpenID(); }}
            style={{ width:"100%",padding:"11px 14px",borderRadius:12,border:"none",background:"linear-gradient(135deg,#00e676,#00e5ff)",color:"#000",fontSize:13,fontWeight:900,cursor:"pointer",fontFamily:"inherit" }}
          >
            🪪 Update & View Scientist ID
          </button>
          <button
            onClick={props.onClose}
            style={{ width:"100%",padding:"9px 14px",borderRadius:12,border:"1px solid "+T.borderSoft,background:T.surfaceAlt,color:T.textDim,fontSize:12,fontWeight:700,cursor:"pointer",fontFamily:"inherit" }}
          >
            Continue Experimenting
          </button>
        </div>
      </div>
    </div>
  );
}

/* ═══ CRACKED GLASS & SAFETY DEBRIEF OVERLAY ═══ */
function HazardDebriefOverlay(props) {
  var hazard = props.hazard;
  var T = props.T || themeStyles("dark");
  if (!hazard) return null;

  return (
    <React.Fragment>
      {!hazard.ppeOn && (
        <svg viewBox="0 0 400 800" preserveAspectRatio="none" style={{ position:"fixed",inset:0,width:"100%",height:"100%",pointerEvents:"none",zIndex:9980,animation:"crackFlash 1.2s ease-out forwards" }}>
          <path d="M200 320 L140 210 L90 120 M200 320 L275 190 L350 90 M200 320 L110 380 L25 460 M200 320 L300 410 L390 520 M200 320 L185 490 L165 680" stroke="rgba(255,255,255,0.75)" strokeWidth="2.5" fill="none" />
          <path d="M140 210 L175 140 M275 190 L240 100 M300 410 L260 510" stroke="rgba(255,82,82,0.7)" strokeWidth="1.5" fill="none" />
        </svg>
      )}
      <div onClick={props.onClose} style={{ position:"fixed",inset:0,zIndex:9990,background:"rgba(10,4,8,0.78)",backdropFilter:"blur(6px)",display:"flex",alignItems:"center",justifyContent:"center",padding:16 }}>
        <div onClick={function(e){e.stopPropagation();}} style={{ width:"100%",maxWidth:370,borderRadius:18,padding:18,background:T.isLight?"#fff5f5":"#14090d",border:"2px solid "+(hazard.ppeOn?"#f59e0b":"#ef4444"),boxShadow:"0 12px 40px rgba(239,68,68,0.35)" }}>
          <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10 }}>
            <span style={{ padding:"3px 9px",borderRadius:99,background:hazard.ppeOn?"rgba(245,158,11,0.2)":"rgba(239,68,68,0.2)",border:"1px solid "+(hazard.ppeOn?"#f59e0b":"#ef4444"),color:hazard.ppeOn?"#fbbf24":"#f87171",fontSize:11,fontWeight:900 }}>
              {hazard.ppeOn ? "🥽 PPE SHIELD ABSORBED BLAST" : "⚠️ LAB SAFETY INCIDENT"}
            </span>
            <span style={{ fontSize:11,fontWeight:800,color:T.textDim }}>💥 #{hazard.explosionCount}</span>
          </div>
          <h3 style={{ fontSize:17,fontWeight:900,color:T.text,margin:"0 0 6px" }}>{hazard.title}</h3>
          <p style={{ fontSize:12,color:T.textDim,lineHeight:1.5,margin:"0 0 12px" }}>{hazard.rule}</p>
          <div style={{ padding:"8px 10px",borderRadius:10,background:T.surfaceAlt,border:"1px solid "+T.borderSoft,fontSize:11,color:hazard.ppeOn?"#00e676":"#fca5a5",marginBottom:12 }}>
            {hazard.ppeOn
              ? "✓ Safety Goggles & Shield protected you! Zero mission penalty."
              : "💡 Tip: Toggle 🥽 PPE Shield ON in the lab HUD before mixing reactive chemicals."}
          </div>
          <button onClick={props.onClose} style={{ width:"100%",padding:"10px 14px",borderRadius:10,border:"none",background:"linear-gradient(135deg,#ef4444,#f97316)",color:"#fff",fontSize:13,fontWeight:900,cursor:"pointer",fontFamily:"inherit" }}>
            ACKNOWLEDGE & RESET
          </button>
        </div>
      </div>
    </React.Fragment>
  );
}

/* ═══ ACTIVE MISSION FLOATING HUD PILL ═══ */
function ActiveMissionHUD(props) {
  var m = props.mission;
  var T = props.T || themeStyles("dark");
  if (!m) return null;

  var ppeOk = m.constraintType !== "require_ppe" || props.ppeEnabled;
  var heatOk = m.constraintType !== "no_heat" || !props.heatOn;

  return (
    <div style={{ margin:"6px 12px 6px",padding:"8px 11px",borderRadius:12,background:T.isLight?"rgba(255,248,231,0.96)":"rgba(15,23,42,0.94)",border:"1.5px solid rgba(250,204,21,0.6)",boxShadow:"0 4px 18px rgba(0,0,0,0.28)",display:"flex",alignItems:"center",justifyContent:"space-between",gap:8 }}>
      <div style={{ minWidth:0,flex:1 }}>
        <div style={{ display:"flex",alignItems:"center",gap:6,marginBottom:2 }}>
          <span style={{ fontSize:11,fontWeight:900,padding:"1px 6px",borderRadius:4,background:"rgba(250,204,21,0.2)",color:"#eab308" }}>{m.code}</span>
          <span style={{ fontSize:12,fontWeight:900,color:T.text,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis" }}>{m.title}</span>
        </div>
        <div style={{ fontSize:11,color:T.textDim }}>
          <span>[ ] {m.desc}</span>
        </div>
        <div style={{ display:"flex",gap:8,marginTop:3,fontSize:11,fontWeight:800 }}>
          <span style={{ color:(ppeOk && heatOk)?"#00e676":"#fb923c" }}>
            {(ppeOk && heatOk) ? "✓ Constraint: " : "⚠ "} {m.constraintText}
          </span>
        </div>
      </div>
      <button aria-label="Close" onClick={props.onExit} title="Exit Mission" style={{ width:24,height:24,borderRadius:"50%",border:"1px solid "+T.borderSoft,background:T.surfaceAlt,color:T.textDim,fontSize:12,fontWeight:900,cursor:"pointer",flexShrink:0 }}>✕</button>
    </div>
  );
}

/* ═══ ILLUSTRATED LAB NOTEBOOK & DISCOVERY CODEX (UPGRADED LOG TAB) ═══ */
function getCodexHazardInfo(item, isReal) {
  if (isReal) {
    if (item.safety === "danger") return { label: "EXPLOSIVE / TOXIC", color: "#ef4444" };
    if (item.safety === "caution") return { label: "CAUTION", color: "#f59e0b" };
    return { label: "SAFE", color: "#00e676" };
  }
  var s = (item.safety || "").toLowerCase();
  if (s.indexOf("explosion") !== -1 || s.indexOf("extreme") !== -1 || item.type === "violent") return { label: "EXPLOSIVE", color: "#ef4444" };
  if (s.indexOf("corrosive") !== -1 || s.indexOf("burn") !== -1 || s.indexOf("toxic") !== -1 || s.indexOf("choking") !== -1) return { label: "CORROSIVE", color: "#f97316" };
  if (s.indexOf("safe") !== -1) return { label: "SAFE", color: "#00e676" };
  return { label: "CAUTION", color: "#eab308" };
}

function getCodexHint(entry) {
  if (entry.isReal) {
    var names = entry.r.map(function(id) {
      var it = typeof REAL_LIFE_ITEMS !== "undefined" ? REAL_LIFE_ITEMS.find(function(x){ return x.id === id; }) : null;
      return it ? it.name : id;
    });
    return "In 3D Real Lab (" + entry.mode + "), combine " + names.join(" + ") + (entry.needsHeat ? " with Heat ON" : "") + (entry.needsElectrodes ? " with DC Electrodes ON" : "") + ".";
  }
  var rNames = entry.r.map(function(id) {
    var it = ITEMS.find(function(x){ return x.id === id; });
    return it ? it.name : id;
  });
  return "In 2D Lab, mix " + rNames.join(" + ") + (entry.needsHeat ? " with Bunsen Burner ON" : "") + ".";
}

function DiscoveryCodexView(props) {
  var T = props.T;
  var log = props.log || [];
  var realFound = props.realFound || [];
  var [search, setSearch] = useState("");
  var [filter, setFilter] = useState("all");
  var [selectedEntry, setSelectedEntry] = useState(null);

  var allEntries = useMemo(function() {
    var list = [];
    RXN.forEach(function(r) {
      var key = r.r.slice().sort().join("+");
      var found = log.indexOf(key) !== -1;
      list.push({
        uid: "2d_" + key,
        isReal: false,
        key: key,
        found: found,
        name: r.name,
        eq: r.eq,
        type: r.type,
        temp: r.temp,
        color: r.color || "#00e676",
        explain: r.explain,
        fact: r.fact,
        safetyInfo: getCodexHazardInfo(r, false),
        r: r.r,
        needsHeat: !!r.needsHeat,
        raw: r
      });
    });
    if (typeof REAL_LIFE_RXNS !== "undefined") {
      REAL_LIFE_RXNS.forEach(function(r) {
        var found = realFound.indexOf(r.id) !== -1;
        list.push({
          uid: "3d_" + r.id,
          isReal: true,
          key: r.id,
          found: found,
          name: r.name,
          eq: r.eq,
          type: r.category || r.mode,
          temp: (r.tempDelta || 0) > 5 ? "exo" : (r.tempDelta || 0) < -2 ? "endo" : "neutral",
          color: r.color || "#00e5ff",
          explain: r.explain,
          fact: r.realLife,
          safetyInfo: getCodexHazardInfo(r, true),
          r: r.r,
          mode: r.mode,
          needsHeat: !!r.needsHeat,
          needsElectrodes: !!r.needsElectrodes,
          raw: r
        });
      });
    }
    return list;
  }, [log, realFound]);

  var discoveredCount = allEntries.filter(function(e){ return e.found; }).length;
  var totalCount = allEntries.length;
  var pct = totalCount > 0 ? Math.round((discoveredCount / totalCount) * 100) : 0;

  var filtered = useMemo(function() {
    var q = search.trim().toLowerCase();
    return allEntries.filter(function(e) {
      if (filter === "discovered" && !e.found) return false;
      if (filter === "locked" && e.found) return false;
      if (filter === "exo" && e.temp !== "exo") return false;
      if (filter === "endo" && e.temp !== "endo") return false;
      if (filter === "precipitate" && e.type !== "precipitation") return false;
      if (filter === "gas" && e.type !== "gas_evolution" && e.type !== "Gas Evolution") return false;
      if (filter === "hazard" && e.safetyInfo.label !== "EXPLOSIVE" && e.safetyInfo.label !== "EXPLOSIVE / TOXIC" && e.safetyInfo.label !== "CORROSIVE") return false;
      if (q) {
        if (!e.found) {
          return e.type.toLowerCase().indexOf(q) !== -1 || getCodexHint(e).toLowerCase().indexOf(q) !== -1;
        }
        return e.name.toLowerCase().indexOf(q) !== -1 || e.eq.toLowerCase().indexOf(q) !== -1 || e.type.toLowerCase().indexOf(q) !== -1;
      }
      return true;
    });
  }, [allEntries, filter, search]);

  var filters = [
    ["all", "All"],
    ["discovered", "Discovered"],
    ["locked", "Locked (Mystery)"],
    ["exo", "Exothermic"],
    ["endo", "Endothermic"],
    ["precipitate", "Precipitate"],
    ["gas", "Gas Evolution"],
    ["hazard", "Hazard"]
  ];

  return (
    <div style={{ padding:"12px 14px 28px",maxWidth:620,margin:"0 auto" }}>
      <div style={{ background:T.surfaceAlt,border:"1px solid "+T.borderSoft,borderRadius:14,padding:14,marginBottom:10 }}>
        <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6 }}>
          <div>
            <div style={{ fontSize:11,fontWeight:900,color:"#00e5ff",letterSpacing:0.8 }}>📖 CHEMISTRY DISCOVERY CODEX</div>
            <div style={{ fontSize:18,fontWeight:900,color:T.text }}>{discoveredCount} / {totalCount} <span style={{ fontSize:12,color:T.textDim,fontWeight:700 }}>({pct}% Complete)</span></div>
          </div>
          <button
            onClick={function(){
              var txt = "📖 My Lab Craft Discovery Codex: " + discoveredCount + "/" + totalCount + " (" + pct + "%) unlocked! 2D Lab (" + log.length + "/" + RXN.length + ") + 3D Real Lab (" + realFound.length + "/" + (typeof REAL_LIFE_RXNS!=="undefined"?REAL_LIFE_RXNS.length:0) + ") 🧪";
              shareToSocial(txt, "Lab Craft Codex");
            }}
            style={{ padding:"7px 10px",borderRadius:10,border:"1px solid rgba(0,230,118,0.45)",background:"rgba(0,230,118,0.12)",color:"#00e676",fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit" }}
          >
            📤 Share
          </button>
        </div>
        <div style={{ height:7,borderRadius:4,background:"rgba(148,163,184,0.18)",overflow:"hidden" }}>
          <div style={{ height:"100%",width:pct+"%",background:"linear-gradient(90deg,#00e676,#00e5ff)",borderRadius:4,transition:"width 0.4s ease" }} />
        </div>
      </div>

      <input
        type="text"
        value={search}
        onChange={function(e){ setSearch(e.target.value); }}
        placeholder="🔍 Search chemical name, formula, or reaction type..."
        style={{ width:"100%",padding:"9px 12px",borderRadius:10,border:"1px solid "+T.borderSoft,background:T.surfaceAlt,color:T.text,fontSize:12,fontFamily:"inherit",marginBottom:8,outline:"none" }}
      />

      <div className="no-scrollbar" style={{ display:"flex",gap:6,overflowX:"auto",paddingBottom:6,marginBottom:8 }}>
        {filters.map(function(f) {
          var active = filter === f[0];
          return (
            <button
              key={f[0]}
              onClick={function(){ setFilter(f[0]); playBeep("tick"); }}
              style={{ flexShrink:0,padding:"5px 10px",borderRadius:99,fontSize:11,fontWeight:800,fontFamily:"inherit",cursor:"pointer",background:active?"rgba(0,229,255,0.18)":T.surfaceAlt,border:"1px solid "+(active?"#00e5ff":T.borderSoft),color:active?"#00e5ff":T.textDim }}
            >
              {f[1]}
            </button>
          );
        })}
      </div>

      <div style={{ display:"flex",flexDirection:"column",gap:8 }}>
        {filtered.map(function(entry) {
          if (entry.found) {
            return (
              <div
                key={entry.uid}
                onClick={function(){ setSelectedEntry(entry); playBeep("tick"); }}
                className="lab-card"
                style={{ padding:"10px 12px",borderRadius:12,background:T.surfaceAlt,border:"1px solid "+entry.color+"44",cursor:"pointer",display:"flex",alignItems:"center",gap:10 }}
              >
                <div style={{ width:12,height:38,borderRadius:6,background:entry.color,boxShadow:"0 0 10px "+entry.color+"66",flexShrink:0 }} />
                <div style={{ minWidth:0,flex:1 }}>
                  <div style={{ display:"flex",alignItems:"center",gap:6,flexWrap:"wrap" }}>
                    <span style={{ fontSize:13,fontWeight:900,color:T.text }}>{entry.name}</span>
                    <span style={{ fontSize:11,fontWeight:900,padding:"1px 6px",borderRadius:4,background:entry.isReal?"rgba(0,229,255,0.15)":"rgba(0,230,118,0.15)",color:entry.isReal?"#00e5ff":"#00e676" }}>
                      {entry.isReal ? "3D REAL LAB" : "2D LAB"}
                    </span>
                    <span style={{ fontSize:11,fontWeight:900,padding:"1px 6px",borderRadius:4,background:entry.safetyInfo.color+"22",color:entry.safetyInfo.color }}>
                      {entry.safetyInfo.label}
                    </span>
                  </div>
                  <div className="font-mono" style={{ fontSize:11,color:T.isLight?"#0369a1":"#7dd3fc",marginTop:3,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis" }}>{entry.eq}</div>
                  <div style={{ fontSize:11,color:T.textDim,marginTop:2,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis" }}>{entry.fact}</div>
                </div>
                <span style={{ fontSize:14,color:T.textDim }}>›</span>
              </div>
            );
          }

          return (
            <div key={entry.uid} style={{ padding:"10px 12px",borderRadius:12,background:T.surfaceAlt,border:"1px dashed "+T.borderSoft,display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,opacity:0.88 }}>
              <div style={{ minWidth:0,flex:1 }}>
                <div style={{ display:"flex",alignItems:"center",gap:6 }}>
                  <span style={{ fontSize:13 }}>🔒</span>
                  <span style={{ fontSize:12,fontWeight:800,color:T.textDim }}>Mystery {entry.isReal ? "3D Experiment" : "Reaction"}</span>
                  <span className="font-mono" style={{ fontSize:11,color:T.textMute,filter:"blur(2.5px)",userSelect:"none" }}>A + B → ???</span>
                </div>
                <div style={{ fontSize:11,color:T.textDim,marginTop:4,lineHeight:1.35 }}>
                  💡 <strong>Hint:</strong> {getCodexHint(entry)}
                </div>
              </div>
              <button
                onClick={function(){ props.onTestInLab(entry.isReal ? "reallab" : "lab"); playBeep("tick"); }}
                style={{ flexShrink:0,padding:"6px 10px",borderRadius:8,border:"1px solid rgba(0,229,255,0.45)",background:"rgba(0,229,255,0.14)",color:"#00e5ff",fontSize:11,fontWeight:900,cursor:"pointer",fontFamily:"inherit" }}
              >
                🧪 Test in Lab
              </button>
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div style={{ textAlign:"center",padding:"28px 16px",margin:"8px 0",borderRadius:14,background:T.surfaceAlt,border:"1px dashed "+T.borderSoft,display:"flex",flexDirection:"column",alignItems:"center",gap:8 }}>
            <span style={{ fontSize:32 }}>🔬</span>
            <div style={{ fontSize:13,fontWeight:800,color:T.text }}>{filter === "found" ? "No discoveries logged yet" : "No codex entries match your filter"}</div>
            <div style={{ fontSize:11,color:T.textDim,maxWidth:240,lineHeight:1.4 }}>{filter === "found" ? "Mix two reactants in the Lab to unlock your first entry forever!" : "Try clearing your search or switching back to All entries."}</div>
            <button
              onClick={function(){
                if (filter === "found") { props.onTestInLab("lab"); }
                else { setSearch(""); setFilter("all"); }
                playBeep("tick");
              }}
              style={{ marginTop:4,padding:"8px 16px",borderRadius:999,border:"1px solid rgba(0,230,118,0.45)",background:"rgba(0,230,118,0.14)",color:"#00e676",fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit",minHeight:36 }}
            >
              {filter === "found" ? "⚗️ Go to Lab Bench" : "Reset Filter"}
            </button>
          </div>
        )}
      </div>

      {selectedEntry && (
        <div onClick={function(){ setSelectedEntry(null); }} style={{ position:"fixed",inset:0,zIndex:9950,background:"rgba(0,0,0,0.85)",backdropFilter:"blur(6px)",display:"flex",alignItems:"center",justifyContent:"center",padding:16 }}>
          <div onClick={function(e){ e.stopPropagation(); }} style={{ width:"100%",maxWidth:400,maxHeight:"88vh",overflowY:"auto",borderRadius:18,padding:18,background:T.isLight?"#fff":"#0c111e",border:"2px solid "+selectedEntry.color }}>
            <div style={{ display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8,marginBottom:10 }}>
              <div>
                <div style={{ display:"flex",alignItems:"center",gap:6,marginBottom:4 }}>
                  <span style={{ fontSize:11,fontWeight:900,padding:"2px 7px",borderRadius:4,background:selectedEntry.safetyInfo.color+"22",color:selectedEntry.safetyInfo.color }}>{selectedEntry.safetyInfo.label}</span>
                  <span style={{ fontSize:11,fontWeight:900,padding:"2px 7px",borderRadius:4,background:"rgba(0,229,255,0.15)",color:"#00e5ff" }}>{selectedEntry.isReal ? "3D REAL LAB" : "2D LAB"}</span>
                </div>
                <h3 style={{ fontSize:17,fontWeight:900,color:T.text,margin:0 }}>{selectedEntry.name}</h3>
              </div>
              <button aria-label="Close" onClick={function(){ setSelectedEntry(null); }} style={{ width:28,height:28,borderRadius:"50%",border:"none",background:T.surfaceAlt,color:T.textDim,fontSize:14,cursor:"pointer" }}>✕</button>
            </div>

            <div style={{ padding:10,borderRadius:10,background:"rgba(0,230,118,0.06)",border:"1px solid rgba(0,230,118,0.2)",marginBottom:10 }}>
              <div style={{ fontSize:11,fontWeight:800,color:"#00e676",marginBottom:2 }}>BALANCED EQUATION</div>
              <div className="font-mono" style={{ fontSize:12.5,fontWeight:700,color:T.text,wordBreak:"break-word" }}>{selectedEntry.eq}</div>
            </div>

            {!selectedEntry.isReal && (function() {
              var prods = parseProducts(selectedEntry.eq);
              if (!prods.length) return null;
              return (
                <div style={{ background:T.surfaceAlt,border:"1px solid "+T.borderSoft,borderRadius:10,padding:8,marginBottom:10 }}>
                  <div style={{ fontSize:11,color:"#40c4ff",fontWeight:800,marginBottom:4 }}>MOLECULAR PREVIEW</div>
                  <div style={{ display:"flex",justifyContent:"center",gap:12,flexWrap:"wrap" }}>
                    {prods.slice(0,3).map(function(p,i){ return <MoleculeView key={i} molKey={p} T={T}/>; })}
                  </div>
                </div>
              );
            })()}

            <div style={{ marginBottom:10 }}>
              <div style={{ fontSize:11,fontWeight:900,color:"#38bdf8",marginBottom:2 }}>WHY IT HAPPENED</div>
              <p style={{ fontSize:12,color:T.text,lineHeight:1.5,margin:0 }}>{selectedEntry.explain}</p>
            </div>

            <div style={{ padding:10,borderRadius:10,background:"rgba(255,215,0,0.06)",border:"1px solid rgba(255,215,0,0.18)",marginBottom:12 }}>
              <div style={{ fontSize:11,fontWeight:900,color:"#eab308",marginBottom:2 }}>REAL-WORLD APPLICATION</div>
              <p style={{ fontSize:12,color:T.text,lineHeight:1.45,margin:0 }}>{selectedEntry.fact}</p>
            </div>

            <div style={{ display:"flex",gap:8 }}>
              <button
                onClick={function(){ props.onTestInLab(selectedEntry.isReal ? "reallab" : "lab"); setSelectedEntry(null); }}
                style={{ flex:1,padding:"9px 12px",borderRadius:10,border:"none",background:"linear-gradient(135deg,#00e676,#00e5ff)",color:"#000",fontSize:12,fontWeight:900,cursor:"pointer",fontFamily:"inherit" }}
              >
                🧪 Run in Lab
              </button>
              <button
                onClick={function(){ shareReaction(selectedEntry.raw); }}
                style={{ padding:"9px 12px",borderRadius:10,border:"1px solid "+T.borderSoft,background:T.surfaceAlt,color:T.text,fontSize:12,fontWeight:800,cursor:"pointer",fontFamily:"inherit" }}
              >
                📤 Share
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══ CAMPAIGN CASE FILES VIEW (UPGRADED QUESTS TAB) ═══ */
function CampaignCaseFilesView(props) {
  var T = props.T;
  var career = props.career;
  var camp = career.campaign || {};
  var allMissions = getAllCampaignMissions();
  var completedCount = allMissions.filter(function(m){ return camp[m.id] && camp[m.id].stars > 0; }).length;
  var totalStars = allMissions.reduce(function(sum, m){ return sum + (camp[m.id] ? camp[m.id].stars : 0); }, 0);
  var maxStars = allMissions.length * 3;
  var rankInfo = getRankForXP(career.xp);

  return (
    <div style={{ padding:"12px 14px 28px",maxWidth:620,margin:"0 auto" }}>
      <div style={{ background:T.surfaceAlt,border:"1.5px solid "+rankInfo.current.color+"55",borderRadius:14,padding:14,marginBottom:12 }}>
        <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,marginBottom:8 }}>
          <div style={{ display:"flex",alignItems:"center",gap:10 }}>
            <div style={{ width:42,height:42,borderRadius:12,background:rankInfo.current.bg,border:"1.5px solid "+rankInfo.current.color,display:"flex",alignItems:"center",justifyContent:"center",fontSize:22 }}>
              {rankInfo.current.badge}
            </div>
            <div>
              <div style={{ fontSize:11,fontWeight:900,color:rankInfo.current.color,letterSpacing:0.6 }}>LV {rankInfo.current.level} • {rankInfo.current.title.toUpperCase()}</div>
              <div style={{ fontSize:15,fontWeight:900,color:T.text }}>Lab Case Files ({completedCount}/{allMissions.length})</div>
              <div style={{ fontSize:11,color:T.textDim }}>⭐ {totalStars} / {maxStars} Career Stars • {career.xp} XP</div>
            </div>
          </div>
          <button
            onClick={function(){
              var report = "🏆 Lab Craft Career Report\n" +
                rankInfo.current.badge + " Rank: Lv " + rankInfo.current.level + " " + rankInfo.current.title + " (" + career.xp + " XP)\n" +
                "📁 Case Files: " + completedCount + "/" + allMissions.length + " | ⭐ Stars: " + totalStars + "/" + maxStars + "\n" +
                "🧪 Come beat my Chemistry Career!";
              shareToSocial(report, "Lab Craft Career Report");
            }}
            style={{ padding:"7px 10px",borderRadius:10,border:"1px solid rgba(255,215,0,0.45)",background:"rgba(255,215,0,0.14)",color:"#eab308",fontSize:11,fontWeight:900,cursor:"pointer",fontFamily:"inherit",flexShrink:0 }}
          >
            📤 Share
          </button>
        </div>
        <div style={{ height:6,borderRadius:3,background:"rgba(148,163,184,0.18)",overflow:"hidden" }}>
          <div style={{ height:"100%",width:rankInfo.progress+"%",background:"linear-gradient(90deg,"+rankInfo.current.color+",#00e676)" }} />
        </div>
        <div style={{ fontSize:11,color:T.textDim,marginTop:4,display:"flex",justifyContent:"space-between" }}>
          <span>{rankInfo.next ? (rankInfo.xpToNext + " XP to " + rankInfo.next.title) : "MAX RANK ACHIEVED!"}</span>
          <span>{Math.round(rankInfo.progress)}%</span>
        </div>
      </div>

      {CAMPAIGN_CHAPTERS.map(function(ch) {
        var chDone = ch.missions.filter(function(m){ return camp[m.id] && camp[m.id].stars > 0; }).length;
        return (
          <div key={ch.id} style={{ marginBottom:14 }}>
            <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:6,padding:"0 2px" }}>
              <div>
                <div style={{ fontSize:13,fontWeight:900,color:ch.color }}>{ch.title}</div>
                <div style={{ fontSize:11,color:T.textDim }}>{ch.subtitle}</div>
              </div>
              <span style={{ fontSize:11,fontWeight:900,padding:"3px 8px",borderRadius:99,background:ch.color+"22",color:ch.color }}>
                {chDone}/{ch.missions.length}
              </span>
            </div>

            <div style={{ display:"flex",flexDirection:"column",gap:7 }}>
              {ch.missions.map(function(m) {
                var rec = camp[m.id] || { stars: 0 };
                var stars = rec.stars || 0;
                return (
                  <div key={m.id} style={{ padding:"10px 12px",borderRadius:12,background:stars>0?(T.isLight?"rgba(0,230,118,0.08)":"rgba(0,230,118,0.06)"):T.surfaceAlt,border:"1px solid "+(stars>0?"rgba(0,230,118,0.35)":T.borderSoft),display:"flex",alignItems:"center",justifyContent:"space-between",gap:10 }}>
                    <div style={{ minWidth:0,flex:1 }}>
                      <div style={{ display:"flex",alignItems:"center",gap:6,marginBottom:2 }}>
                        <span style={{ fontSize:11,fontWeight:900,padding:"1px 5px",borderRadius:4,whiteSpace:"nowrap",flexShrink:0,background:ch.color+"22",color:ch.color }}>{m.code}</span>
                        <span style={{ fontSize:12.5,fontWeight:900,color:T.text }}>{m.title}</span>
                      </div>
                      <div style={{ fontSize:11,color:T.textDim,lineHeight:1.35,marginBottom:4 }}>{m.desc}</div>
                      <div style={{ display:"flex",alignItems:"center",gap:8,flexWrap:"wrap" }}>
                        <span style={{ fontSize:11,color:"#fbbf24",fontWeight:700 }}>⚡ {m.constraintText}</span>
                        <span style={{ fontSize:11,letterSpacing:1 }}>
                          {[1,2,3].map(function(s){ return <span key={s} style={{ opacity:stars>=s?1:0.25 }}>⭐</span>; })}
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={function(){ props.onLaunchMission(m); playBeep("tick"); }}
                      style={{ flexShrink:0,padding:"8px 11px",borderRadius:10,border:"none",background:stars===3?"rgba(0,230,118,0.18)":("linear-gradient(135deg,"+ch.color+",#38bdf8)"),color:stars===3?"#00e676":"#000",fontSize:11,fontWeight:900,cursor:"pointer",fontFamily:"inherit" }}
                    >
                      {stars > 0 ? "Replay" : "🚀 Launch"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ═══ MAIN LAB CRAFT COMPONENT ═══ */

/* ═══ LABCRAFT VOLUMETRIC SMOKE, SPARKS & EXOTHERMIC FOAM CANVAS OVERLAY ═══ */
function LabCraftFXCanvas(props) {
  var canvasRef = useRef(null);
  var stateRef = useRef(props);
  stateRef.current = props;

  useEffect(function() {
    var canvas = canvasRef.current;
    if (!canvas) return;
    var ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Pre-bake soft organic volumetric cloud puff sprite (reused across all smoke plumes)
    var puffCanvas = document.createElement("canvas");
    puffCanvas.width = 96;
    puffCanvas.height = 96;
    var pctx = puffCanvas.getContext("2d");
    var puffs = [
      { x: 48, y: 48, r: 44, a: 0.45 },
      { x: 36, y: 42, r: 27, a: 0.35 },
      { x: 58, y: 44, r: 26, a: 0.35 },
      { x: 46, y: 58, r: 28, a: 0.30 }
    ];
    for (var i = 0; i < puffs.length; i++) {
      var pf = puffs[i];
      var g = pctx.createRadialGradient(pf.x, pf.y, 1, pf.x, pf.y, pf.r);
      g.addColorStop(0, "rgba(255,255,255," + pf.a + ")");
      g.addColorStop(0.55, "rgba(235,245,255," + (pf.a * 0.45) + ")");
      g.addColorStop(1, "rgba(255,255,255,0)");
      pctx.fillStyle = g;
      pctx.beginPath();
      pctx.arc(pf.x, pf.y, pf.r, 0, Math.PI * 2);
      pctx.fill();
    }

    // Small caches for tinted smoke puffs & glowing foam bubbles (eliminates shadowBlur & per-frame gradients)
    var tintedPuffCache = new Map();
    function getTintedPuff(hex) {
      if (!hex) return puffCanvas;
      var cached = tintedPuffCache.get(hex);
      if (cached) return cached;
      if (tintedPuffCache.size >= 12) tintedPuffCache.clear();
      var c = document.createElement("canvas");
      c.width = 96; c.height = 96;
      var cctx = c.getContext("2d");
      cctx.drawImage(puffCanvas, 0, 0);
      cctx.globalCompositeOperation = "source-atop";
      cctx.fillStyle = hex;
      cctx.globalAlpha = 0.72;
      cctx.fillRect(0, 0, 96, 96);
      cctx.globalAlpha = 1;
      cctx.globalCompositeOperation = "source-over";
      tintedPuffCache.set(hex, c);
      return c;
    }

    // Soap-like bubble: clear middle, bright rim and one highlight
    var foamSprite = document.createElement("canvas");
    foamSprite.width = 64; foamSprite.height = 64;
    (function() {
      var c = foamSprite.getContext("2d");
      var g = c.createRadialGradient(32, 32, 8, 32, 32, 29);
      g.addColorStop(0, "rgba(255,255,255,0.10)");
      g.addColorStop(0.75, "rgba(255,255,255,0.28)");
      g.addColorStop(0.95, "rgba(255,255,255,0.85)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = g; c.beginPath(); c.arc(32, 32, 30, 0, Math.PI * 2); c.fill();
      c.fillStyle = "rgba(255,255,255,0.9)"; c.beginPath(); c.ellipse(23, 21, 6, 4, -0.7, 0, Math.PI * 2); c.fill();
    })();

    function bakeFire(stops) {
      var c = document.createElement("canvas"); c.width = 48; c.height = 48;
      var x = c.getContext("2d"), g = x.createRadialGradient(24, 24, 1, 24, 24, 23);
      stops.forEach(function(st) { g.addColorStop(st[0], st[1]); });
      x.fillStyle = g; x.fillRect(0, 0, 48, 48);
      return c;
    }
    var fireHot = bakeFire([[0, "rgba(255,244,200,0.95)"], [0.4, "rgba(255,190,70,0.6)"], [1, "rgba(255,120,20,0)"]]);
    var fireCool = bakeFire([[0, "rgba(255,130,30,0.7)"], [0.5, "rgba(214,60,10,0.35)"], [1, "rgba(150,20,0,0)"]]);

    var flames = [];
    var bubbles = [];
    var flameTimer = 0;
    var bubbleTimer = 0;
    var prevLeft = stateRef.current.leftId, prevRight = stateRef.current.rightId;
    var pourLeftAt = -1e9, pourRightAt = -1e9;
    var POUR_MS = 1300;

    var smokeParticles = [];
    var sparkParticles = [];
    var foamBubbles = [];
    var dropParticles = [];
    var rafId = 0;
    var lastTime = performance.now();
    var lastIdleDraw = 0;
    var smokeTimer = 0;
    var sparkTimer = 0;
    var foamTimer = 0;
    var hasDrawnSomething = false;

    // Cached dimensions updated only on mount / resize / ResizeObserver (zero forced reflow in rAF)
    var cachedW = 360;
    var cachedH = 450;
    var cachedDpr = Math.min(window.devicePixelRatio || 1, 1.25);

    function syncSize() {
      var parent = canvas.parentElement;
      if (!parent) return;
      var w = parent.clientWidth || 360;
      var h = parent.clientHeight || 450;
      var dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      cachedW = w;
      cachedH = h;
      cachedDpr = dpr;
      var targetW = Math.floor(w * dpr);
      var targetH = Math.floor(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    }
    syncSize();
    var ro = null;
    if (typeof ResizeObserver !== "undefined" && canvas.parentElement) {
      ro = new ResizeObserver(syncSize);
      ro.observe(canvas.parentElement);
    }
    window.addEventListener("resize", syncSize, { passive: true });

    function spawnSmoke(cx, rimY, st) {
      if (smokeParticles.length >= 28) return;
      var tint = st.smokeTint || "255,255,255";
      smokeParticles.push({
        x: cx + (Math.random() - 0.5) * 86,
        y: rimY + 12 + (Math.random() - 0.5) * 16,
        vx: (Math.random() - 0.5) * 24,
        vy: -(48 + Math.random() * 58),
        size: 38 + Math.random() * 44,
        grow: 34 + Math.random() * 38,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.85,
        life: 0,
        maxLife: 1.7 + Math.random() * 1.4,
        alpha: st.isSmoking ? (0.42 + Math.random() * 0.25) : 0.16,
        tint: tint
      });
    }

    function spawnSpark(cx, rimY, st) {
      if (sparkParticles.length >= 36) return;
      var colors = st.isFlaming
        ? ["#fffbeb", "#fde047", "#fb923c", "#ff3d00"]
        : ["#e0f2fe", "#38bdf8", "#a855f7", "#fde047"];
      var col = colors[Math.floor(Math.random() * colors.length)];
      var angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.35;
      var speed = 95 + Math.random() * 175;
      sparkParticles.push({
        x: cx + (Math.random() - 0.5) * 76,
        y: rimY + 18 + (Math.random() - 0.5) * 18,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        r: 1.6 + Math.random() * 2.6,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.65,
        color: col
      });
    }

    function spawnFoam(cx, surf, scale, st) {
      if (foamBubbles.length >= (st.foams ? 70 : 34)) return;
      foamBubbles.push({
        x: cx + (Math.random() - 0.5) * 168 * scale,
        y: surf + (Math.random() - 0.6) * 9,
        vx: (Math.random() - 0.5) * 8,
        vy: st.foams ? -(24 + Math.random() * 34) : -(1 + Math.random() * 7),
        r: st.foams ? 6 + Math.random() * 10 : 2.4 + Math.random() * 4.6,
        life: 0,
        maxLife: st.foams ? 2 + Math.random() * 1.6 : 0.7 + Math.random() * 1.1
      });
    }

    function spawnBubble(cx, floorY, scale) {
      if (bubbles.length >= 60) return;
      bubbles.push({
        x: cx + (Math.random() - 0.5) * 160 * scale,
        y: floorY - Math.random() * 14,
        r: 0.8 + Math.random() * 2.4,
        v: 42 + Math.random() * 46,
        ph: Math.random() * 6
      });
    }

    // Thin stream that keeps the tube's direction and then bends down under gravity
    function drawStream(mx, my, dir, tx, ty, age, color) {
      var head = Math.min(1, age / 260), tail = Math.max(0, (age - (POUR_MS - 260)) / 260);
      var qx = mx + dir * 26, qy = my + 12;
      ctx.lineCap = "round";
      var prev = null;
      for (var n = 0; n <= 18; n++) {
        var t = tail + (head - tail) * (n / 18), v = 1 - t;
        var x = v * v * mx + 2 * v * t * qx + t * t * tx, y = v * v * my + 2 * v * t * qy + t * t * ty;
        if (prev) {
          ctx.lineWidth = 4.6 - 2.2 * t;
          ctx.strokeStyle = color; ctx.globalAlpha = 0.85;
          ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(x, y); ctx.stroke();
          ctx.lineWidth = 1; ctx.strokeStyle = "#ffffff"; ctx.globalAlpha = 0.5;
          ctx.beginPath(); ctx.moveTo(prev[0] - 0.9, prev[1]); ctx.lineTo(x - 0.9, y); ctx.stroke();
        }
        prev = [x, y];
      }
      if (head >= 1 && tail < 1) {
        var rp = (age % 420) / 420;
        ctx.globalAlpha = (1 - rp) * 0.7; ctx.lineWidth = 1.2; ctx.strokeStyle = "#ffffff";
        ctx.beginPath(); ctx.ellipse(tx, ty, 5 + 26 * rp, 1 + 3.4 * rp, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    function spawnSplash(x, y, color) {
      if (dropParticles.length >= 24) return;
      dropParticles.push({ x: x, y: y, vx: (Math.random() - 0.5) * 70, vy: -(40 + Math.random() * 60), floor: y, size: 0.9 + Math.random() * 1.3, color: color });
    }

    function swapPop(arr, idx) {
      var last = arr.length - 1;
      if (idx !== last) arr[idx] = arr[last];
      arr.pop();
    }

    function loop(now) {
      rafId = requestAnimationFrame(loop);
      if (document.hidden) { lastTime = now; return; }

      var st = stateRef.current;
      if (st.leftId !== prevLeft) { prevLeft = st.leftId; pourLeftAt = st.leftId ? now : -1e9; }
      if (st.rightId !== prevRight) { prevRight = st.rightId; pourRightAt = st.rightId ? now : -1e9; }
      var leftAge = now - pourLeftAt, rightAge = now - pourRightAt;
      var showPour = leftAge < POUR_MS || rightAge < POUR_MS;
      var isActive = showPour || st.isFlaming || st.isSmoking || st.isBoiling || st.running || st.foams;
      var hasParticles = smokeParticles.length > 0 || sparkParticles.length > 0 || foamBubbles.length > 0 || dropParticles.length > 0 || flames.length > 0 || bubbles.length > 0;

      // Throttle when completely idle (skip clearing/redrawing empty canvas at 60 FPS)
      if (!isActive && !hasParticles) {
        if (hasDrawnSomething) {
          ctx.setTransform(cachedDpr, 0, 0, cachedDpr, 0, 0);
          ctx.clearRect(0, 0, cachedW, cachedH);
          hasDrawnSomething = false;
        }
        lastTime = now;
        return;
      }

      var dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      var dpr = cachedDpr;
      var w = cachedW;
      var h = cachedH;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      hasDrawnSomething = true;

      var cx = w * 0.5;
      var scale = Math.min(220, w - 156) / LC_BEAKER.w;
      var rimY = LC_BEAKER.top + LC_BEAKER.rimY * scale;
      var surf = LC_BEAKER.top + st.surfaceY * scale;
      var floorY = LC_BEAKER.top + LC_BEAKER.floor * scale;

      // 1. Reagents are poured once, when they are added
      if (showPour) {
        var rigLeft = (w - Math.min(w, 420)) / 2;
        var mouthL = rigLeft + 104, mouthR = w - rigLeft - 104;
        ctx.save();
        if (leftAge < POUR_MS) {
          drawStream(mouthL, 62, 1, cx - 30 * scale, surf, leftAge, st.leftColor);
          if (leftAge > 260 && Math.random() < 0.4) spawnSplash(cx - 30 * scale, surf, st.leftColor);
        }
        if (rightAge < POUR_MS) {
          drawStream(mouthR, 62, -1, cx + 30 * scale, surf, rightAge, st.rightColor);
          if (rightAge > 260 && Math.random() < 0.4) spawnSplash(cx + 30 * scale, surf, st.rightColor);
        }
        ctx.restore();
      }

      // 2. Exothermic Radiant Rim Aura
      if (st.isFlaming || (st.isExothermic && st.running)) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        var glowCol = st.isFlaming ? "255,120,20" : st.isExothermic ? "251,146,60" : "0,229,255";
        var pulse = 0.85 + Math.sin(now * 0.008) * 0.15;
        var aura = ctx.createRadialGradient(cx, rimY + 34, 8, cx, rimY + 34, 128 * pulse);
        aura.addColorStop(0, "rgba(255,250,210," + (st.isFlaming ? 0.5 : 0.12) + ")");
        aura.addColorStop(0.35, "rgba(" + glowCol + "," + (st.isFlaming ? 0.4 : 0.1) + ")");
        aura.addColorStop(1, "rgba(" + glowCol + ",0)");
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(cx, rimY + 34, 128 * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 3. Emit Particles based on Reaction State (no idle smoke when benchCount === 0)
      smokeTimer += dt;
      sparkTimer += dt;
      foamTimer += dt;

      flameTimer += dt;
      bubbleTimer += dt;

      if (st.isSmoking && smokeTimer >= (st.running || st.isFlaming ? 0.065 : 0.16)) {
        smokeTimer = 0;
        spawnSmoke(cx, surf - 14, st);
      }

      if (st.isFlaming && sparkTimer >= 0.05) {
        sparkTimer = 0;
        spawnSpark(cx, surf - 18, st);
      }

      if (st.isFlaming && flameTimer >= 0.016 && flames.length < 80) {
        flameTimer = 0;
        for (var q = 0; q < 2; q++) flames.push({ x: cx + (Math.random() + Math.random() - 1) * 46 * scale, y: surf - 2, vx: 0, vy: -(80 + Math.random() * 110), r: 15 + Math.random() * 15, life: 0, maxLife: 0.45 + Math.random() * 0.45, ph: Math.random() * 6 });
      }

      var fizzing = st.running && st.isGasReaction;
      if ((fizzing || st.isBoiling || st.isFlaming) && bubbleTimer >= (fizzing ? 0.02 : 0.05)) {
        bubbleTimer = 0;
        spawnBubble(cx, floorY, scale);
        if (fizzing) spawnBubble(cx, floorY, scale);
      }

      if ((fizzing || st.foams || st.isBoiling) && foamTimer >= (st.isBoiling && !fizzing ? 0.09 : 0.03)) {
        foamTimer = 0;
        spawnFoam(cx, surf, scale, st);
      }

      // Gas bubbles climb through the liquid and swell slightly
      ctx.lineWidth = 0.8;
      for (var b = bubbles.length - 1; b >= 0; b--) {
        var bb = bubbles[b];
        bb.y -= bb.v * dt;
        bb.r += 0.5 * dt;
        if (bb.y <= surf + 3) { swapPop(bubbles, b); continue; }
        var bx = bb.x + Math.sin(now * 0.006 + bb.ph) * 2;
        ctx.globalAlpha = 0.75;
        ctx.fillStyle = "rgba(255,255,255,0.18)";
        ctx.strokeStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath(); ctx.arc(bx, bb.y, bb.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      ctx.globalAlpha = 1;

      if (flames.length) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (var fl = flames.length - 1; fl >= 0; fl--) {
          var fm = flames[fl];
          fm.life += dt;
          if (fm.life >= fm.maxLife) { swapPop(flames, fl); continue; }
          var u = fm.life / fm.maxLife;
          fm.y += fm.vy * dt;
          fm.x += (cx - fm.x) * 1.6 * dt + Math.sin(now * 0.012 + fm.ph) * 22 * dt;
          var fs = fm.r * (1.25 - u) * 2;
          ctx.globalAlpha = (1 - u) * 0.42;
          ctx.drawImage(u < 0.42 ? fireHot : fireCool, fm.x - fs / 2, fm.y - fs * 0.75, fs, fs * 1.5);
        }
        ctx.restore();
      }

      // 4. Draw & Update Volumetric Smoke Plumes (pre-tinted sprite, zero shadowBlur)
      var activePuffSprite = getTintedPuff(st.smokeColorHex);
      for (var s = smokeParticles.length - 1; s >= 0; s--) {
        var sp = smokeParticles[s];
        sp.life += dt;
        if (sp.life >= sp.maxLife) { swapPop(smokeParticles, s); continue; }
        var p = sp.life / sp.maxLife;
        sp.x += (sp.vx + Math.sin(now * 0.002 + s) * 12) * dt;
        sp.y += sp.vy * dt;
        sp.rot += sp.vrot * dt;
        var curSize = sp.size + sp.grow * p;
        var fade = Math.sin(p * Math.PI) * sp.alpha;

        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.rotate(sp.rot);
        ctx.globalAlpha = Math.max(0, Math.min(1, fade));
        ctx.drawImage(activePuffSprite, -curSize / 2, -curSize / 2, curSize, curSize);
        ctx.restore();
      }

      // 5. Draw Glowing Overflowing Foam Clusters (pre-baked sprite, zero shadowBlur/gradients)
      for (var f = foamBubbles.length - 1; f >= 0; f--) {
        var fb = foamBubbles[f];
        fb.life += dt;
        if (fb.life >= fb.maxLife) { swapPop(foamBubbles, f); continue; }
        var fp = fb.life / fb.maxLife;
        fb.x += fb.vx * dt;
        fb.y += fb.vy * dt;
        fb.vy += (fb.r > 7 ? 12 : 2) * dt;
        var fr = fb.r * (0.65 + Math.sin(fp * Math.PI) * 0.55);
        var fa = (1 - fp * fp) * 0.92;

        var fDraw = fr * 2;

        ctx.globalAlpha = fa;
        ctx.drawImage(foamSprite, fb.x - fDraw / 2, fb.y - fDraw / 2, fDraw, fDraw);
      }
      ctx.globalAlpha = 1;

      // 6. Draw Additive Golden Sparks & Pour Droplets
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (var k = sparkParticles.length - 1; k >= 0; k--) {
        var sk = sparkParticles[k];
        sk.life += dt;
        if (sk.life >= sk.maxLife) { swapPop(sparkParticles, k); continue; }
        var kp = sk.life / sk.maxLife;
        var prevX = sk.x, prevY = sk.y;
        sk.x += sk.vx * dt;
        sk.y += sk.vy * dt;
        sk.vy += 160 * dt;

        ctx.globalAlpha = 1 - kp;
        ctx.strokeStyle = sk.color;
        ctx.lineWidth = sk.r * (1.2 - kp * 0.5);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(prevX, prevY);
        ctx.lineTo(sk.x, sk.y);
        ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(sk.x, sk.y, sk.r * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalCompositeOperation = "source-over";
      for (var d = dropParticles.length - 1; d >= 0; d--) {
        var dp = dropParticles[d];
        dp.vy += 420 * dt;
        dp.x += dp.vx * dt;
        dp.y += dp.vy * dt;
        if (dp.y > dp.floor) { swapPop(dropParticles, d); continue; }
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = dp.color;
        ctx.beginPath();
        ctx.arc(dp.x, dp.y, dp.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    rafId = requestAnimationFrame(loop);
    return function() {
      cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      window.removeEventListener("resize", syncSize);
      tintedPuffCache.clear();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: 28
      }}
    />
  );
}

/* ═══ REALISTIC BENCH GLASSWARE ═══ */
function lcMix(a, b, t) {
  var h = function(c) {
    var m = /^#([0-9a-f]{6})/i.exec(c || "");
    var n = parseInt(m ? m[1] : "bfe3ee", 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  };
  var x = h(a), y = h(b);
  return "#" + x.map(function(v, i) { return Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0"); }).join("");
}

var LC_WATER = "#bfe3ee";
// Colour each reagent really gives a solution. Anything not listed is colourless.
var LC_SOLUTION_COLORS = { cuso4: "#2f8fe0", kmno4: "#7a1fa2", litmus: "#8b6fc4", i2: "#a8621b", luminol: "#dfeac4", dish_soap: "#f3a6c4", fe2o3: "#a3492a", starch: "#e9eef0", baking_soda: "#dcebf0", ca_oh_2: "#e3ecee", caco3: "#e6ecec", vinegar: "#eee9cc", hno3: "#eee6c2" };
var LC_SOLID_COLORS = { na: "#c9ced4", k: "#b9bfd0", fe: "#7d7f86", zn: "#a9b4ba", mg: "#d5dade", cu: "#c46a35", al: "#c3cace", c: "#2b2b2e", s: "#e6c71f", mno2: "#2c2a2a", fe2o3: "#8c3b22", caco3: "#eef0ee", i2: "#3d2a4a" };

// Decides what the vessel should look like from the bench contents and the reaction data.
function getVesselLook(bench, rx, underway) {
  var look = { liquid: LC_WATER, alpha: 0.42, glow: null, cloud: null, solids: [] };
  if (rx && underway) {
    var pair = bench.map(function(b) { return b.id; }).sort().join("+");
    if (rx.anim === "luminol_glow") { look.liquid = "#2f9bff"; look.alpha = 0.8; look.glow = "#38bdf8"; }
    else if (rx.type === "precipitation") { look.cloud = rx.color; look.liquid = lcMix(rx.color, LC_WATER, 0.45); look.alpha = 0.72; }
    else if (pair === "cu+hno3") { look.liquid = "#2f9c95"; look.alpha = 0.78; }
    else if (rx.type === "gas_evolution") { look.liquid = lcMix(rx.color, LC_WATER, 0.7); look.alpha = 0.5; }
    else if (rx.type !== "neutralization" && rx.type !== "violent" && rx.type !== "combustion") { look.liquid = lcMix(rx.color, LC_WATER, 0.3); look.alpha = 0.7; }
    return look;
  }
  bench.forEach(function(b) {
    if (LC_SOLID_COLORS[b.id]) look.solids.push({ id: b.id, color: LC_SOLID_COLORS[b.id], floats: b.id === "na" || b.id === "k" });
    var c = LC_SOLUTION_COLORS[b.id];
    if (!c || (LC_SOLID_COLORS[b.id] && b.id !== "i2")) return;
    look.liquid = look.alpha > 0.5 ? lcMix(look.liquid, c, 0.5) : c;
    look.alpha = b.id === "kmno4" || b.id === "cuso4" || b.id === "i2" ? 0.82 : 0.6;
  });
  return look;
}

// Geometry is shared with LabCraftFXCanvas so streams and bubbles meet the drawn surface.
var LC_BEAKER = { w: 220, h: 232, rimY: 14, top: 84, floor: 220 };
function lcBeakerY(ml) { return 206 - ml * 0.336; }

function RealisticBeaker(props) {
  var look = props.look;
  var surfY = lcBeakerY(props.ml);
  var deep = lcMix(look.liquid, "#04121c", 0.45);
  var light = lcMix(look.liquid, "#ffffff", 0.45);
  var spin = props.stirRpm > 0;
  var dip = spin ? 8 + 34 * Math.min(1, props.stirRpm / 1500) : 0;
  var inside = "M17 16 V198 Q17 221 42 221 H178 Q203 221 203 198 V16 Z";
  var mercury = Math.max(8, Math.min(118, 8 + props.temp));
  return (
    <svg viewBox="0 0 220 232" width="100%" style={{ display: "block", overflow: "visible" }} aria-hidden="true">
      <defs>
        <clipPath id="lcbIn"><path d={inside} /></clipPath>
        <linearGradient id="lcbLiq" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={look.liquid} stopOpacity={look.alpha} />
          <stop offset="1" stopColor={deep} stopOpacity={Math.min(0.95, look.alpha + 0.14)} />
        </linearGradient>
        <linearGradient id="lcbEdge" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#02070d" stopOpacity="0.55" />
          <stop offset="0.12" stopColor="#ffffff" stopOpacity="0.10" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="0.86" stopColor="#ffffff" stopOpacity="0.07" />
          <stop offset="1" stopColor="#02070d" stopOpacity="0.6" />
        </linearGradient>
        <linearGradient id="lcbGlass" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#e8f4fb" stopOpacity="0.34" />
          <stop offset="0.07" stopColor="#e8f4fb" stopOpacity="0.07" />
          <stop offset="0.93" stopColor="#e8f4fb" stopOpacity="0.05" />
          <stop offset="1" stopColor="#e8f4fb" stopOpacity="0.28" />
        </linearGradient>
        <linearGradient id="lcbShine" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="0.6" stopColor="#ffffff" stopOpacity="0.20" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="lcbSurf" cx="0.4" cy="0.3" r="0.75">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="0.45" stopColor={light} stopOpacity="0.75" />
          <stop offset="1" stopColor={look.liquid} stopOpacity="0.85" />
        </radialGradient>
        {look.cloud && <radialGradient id="lcbCloud"><stop offset="0" stopColor={look.cloud} stopOpacity="0.6" /><stop offset="1" stopColor={look.cloud} stopOpacity="0" /></radialGradient>}
      </defs>

      {look.glow && <ellipse cx="110" cy="140" rx="128" ry="112" fill={look.glow} opacity="0.20" style={{ filter: "blur(16px)" }} />}

      {/* Back of the glass and far side of the rim */}
      <path d={inside} fill="url(#lcbGlass)" />
      <ellipse cx="110" cy="14" rx="95" ry="8.5" fill="rgba(226,240,248,0.06)" stroke="rgba(226,240,248,0.45)" strokeWidth="1.2" />

      {/* pH electrode */}
      <rect x="33" y="-14" width="9" height="20" rx="2" fill="#1f2937" stroke="#475569" strokeWidth="0.6" />
      <rect x="34.5" y="6" width="6" height="142" fill="rgba(214,234,244,0.30)" stroke="rgba(235,246,252,0.65)" strokeWidth="0.8" />
      <rect x="36.8" y="6" width="1.4" height="138" fill="#8f9aa6" />
      <circle cx="37.5" cy="152" r="5.5" fill="rgba(190,222,238,0.55)" stroke="rgba(240,250,255,0.85)" strokeWidth="0.9" />

      {/* Alcohol thermometer: the red column follows the temperature */}
      <rect x="181" y="-14" width="6.5" height="170" rx="3.2" fill="rgba(226,240,248,0.26)" stroke="rgba(240,248,252,0.7)" strokeWidth="0.8" />
      {[20, 38, 56, 74, 92, 110, 128].map(function(y) { return <line key={y} x1="184.6" y1={y} x2="187" y2={y} stroke="rgba(240,248,252,0.75)" strokeWidth="0.7" />; })}
      <rect x="183.4" y="0" width="1.8" height="152" fill="#dc2626" style={{ transformOrigin: "184px 152px", transform: "scaleY(" + (mercury / 152).toFixed(3) + ")", transition: "transform 1.2s ease" }} />
      <circle cx="184.3" cy="155" r="4.6" fill="#dc2626" stroke="rgba(255,255,255,0.6)" strokeWidth="0.8" />

      {/* Liquid: slides up and down inside the glass */}
      <g clipPath="url(#lcbIn)">
        <g style={{ transform: "translateY(" + surfY + "px)", transition: "transform 0.9s cubic-bezier(.3,.7,.3,1)" }}>
          <path d="M10 0 Q110 15 210 0 V240 H10 Z" fill="url(#lcbLiq)" style={{ transition: "fill 0.6s ease" }} />
          <ellipse cx="110" cy="0" rx="93" ry="7.6" fill="url(#lcbSurf)" className={spin ? "lc-surface-rock" : undefined} style={{ transformOrigin: "110px 0px" }} />
          <path d="M17 0 Q110 15.5 203 0" fill="none" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="1.1" />
          {spin && (
            <g opacity="0.8">
              <ellipse cx="110" cy="0.6" rx="24" ry="3.4" fill={deep} opacity="0.55" />
              <path d={"M88 1 Q106 " + (dip * 0.35) + " 109 " + dip + " Q112 " + (dip * 0.35) + " 132 1 Z"} fill="#ffffff" opacity="0.18" />
              <ellipse cx="110" cy="0.6" rx="36" ry="4.6" fill="none" stroke="#ffffff" strokeOpacity="0.3" strokeWidth="0.8" />
            </g>
          )}
        </g>

        {look.cloud && (
          <g className="lc-cloud">
            <ellipse cx="78" cy="140" rx="80" ry="58" fill="url(#lcbCloud)" />
            <ellipse cx="146" cy="172" rx="78" ry="52" fill="url(#lcbCloud)" />
          </g>
        )}
        {look.cloud && props.settled && <path d="M17 223 V209 Q60 200 110 206 Q160 199 203 210 V223 Z" fill={lcMix(look.cloud, "#5b4a20", 0.12)} opacity="0.92" />}

        {look.solids.map(function(sd, i) {
          var x = 74 + i * 58, y = sd.floats ? surfY - 3 : 209;
          return (
            <g key={sd.id} style={{ transform: "translate(" + x + "px," + y + "px)", transition: "transform 0.9s ease" }}>
              <path d="M0 9 L3 1 L11 -2 L19 2 L22 9 Z" fill={sd.color} stroke="rgba(0,0,0,0.45)" strokeWidth="0.7" />
              <path d="M3 1 L11 -2 L12 4 Z" fill="#ffffff" opacity="0.35" />
              {!sd.floats && <path d="M20 10 L23 4 L30 4 L33 10 Z M-9 10 L-6 5 L-1 6 L1 10 Z" fill={sd.color} stroke="rgba(0,0,0,0.4)" strokeWidth="0.6" />}
            </g>
          );
        })}

        {/* Magnetic stir bar seen from the side: it turns flat on the base */}
        <ellipse cx="110" cy="216" rx="24" ry="3.4" fill="#000" opacity="0.28" />
        {spin && <ellipse cx="110" cy="212" rx="20" ry="4" fill="#ffffff" opacity="0.16" />}
        <rect x="90" y="208" width="40" height="7.5" rx="3.7" fill="#f3f6f8" stroke="#aeb8c0" strokeWidth="0.7" style={{ transformOrigin: "110px 212px", animation: spin ? "stirBarSide " + props.stirDuration + "s infinite ease-in-out" : "none" }} />

        <path d={inside} fill="url(#lcbEdge)" />
      </g>

      {/* Printed white scale, matches the liquid level */}
      <g stroke="#f4f9fc" strokeOpacity="0.78" fill="#f4f9fc" fillOpacity="0.88" fontSize="10" fontWeight="600" style={{ fontFamily: "inherit" }}>
        {[100, 200, 300, 400, 500].map(function(ml) {
          var y = lcBeakerY(ml);
          return (
            <g key={ml}>
              <line x1="56" y1={y} x2="72" y2={y + 0.8} strokeWidth="1.2" />
              <text x="76" y={y + 4.2} stroke="none">{ml === 500 ? "500 mL" : ml}</text>
              {ml < 500 && <line x1="56" y1={y - 16.8} x2="65" y2={y - 16.3} strokeWidth="0.8" />}
            </g>
          );
        })}
      </g>

      {/* Front glass: walls, thick base, spout and window reflections */}
      <path d="M15 14 V198 Q15 224 42 224 H178 Q205 224 205 198 V14" fill="none" stroke="rgba(226,240,248,0.62)" strokeWidth="2" />
      <path d="M24 212 Q40 220.5 64 220.5 H156 Q180 220.5 196 212" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M22 26 Q26 100 23 188 L30 190 Q34 100 30 27 Z" fill="url(#lcbShine)" />
      <path d="M196 30 Q194 110 197 176" fill="none" stroke="#ffffff" strokeOpacity="0.32" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M148 34 Q160 36 172 34 L172 82 Q160 85 149 82 Z" fill="#ffffff" opacity="0.07" />
      <path d="M205 14 A95 8.5 0 0 1 15 14 L4 9 Q9 15 15 19" fill="none" stroke="rgba(245,251,255,0.85)" strokeWidth="1.9" strokeLinejoin="round" />
    </svg>
  );
}

function RealisticBurner(props) {
  var on = props.state !== "off";
  var roar = props.state === "roar";
  return (
    <svg viewBox="0 0 260 76" width="100%" style={{ display: "block", overflow: "visible" }} aria-hidden="true">
      <defs>
        <linearGradient id="lcbnSteel" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#3a424b" /><stop offset="0.35" stopColor="#c3ccd4" /><stop offset="1" stopColor="#30373f" /></linearGradient>
        <linearGradient id="lcbnBrass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#7a4e12" /><stop offset="0.35" stopColor="#f0c566" /><stop offset="1" stopColor="#6b430d" /></linearGradient>
        <linearGradient id="lcbnOuter" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#2f5bff" stopOpacity="0.75" /><stop offset="0.55" stopColor="#4d8dff" stopOpacity="0.45" /><stop offset="1" stopColor={roar ? "#a78bfa" : "#7dd3fc"} stopOpacity="0.05" /></linearGradient>
        <linearGradient id="lcbnInner" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#7fd6ff" stopOpacity="0.95" /><stop offset="1" stopColor="#e8fbff" stopOpacity="0.9" /></linearGradient>
      </defs>
      <ellipse cx="130" cy="74" rx="112" ry="4" fill="#000" opacity="0.45" />
      {/* Tripod and gauze */}
      <path d="M44 5 L30 73 M216 5 L230 73" stroke="#4b5560" strokeWidth="3.6" strokeLinecap="round" />
      <path d="M44 5 L30 73 M216 5 L230 73" stroke="#9aa5af" strokeOpacity="0.45" strokeWidth="1" strokeLinecap="round" />
      <rect x="36" y="2" width="188" height="3.6" rx="1.6" fill="#77828d" />
      <path d="M38 3.8 H222" stroke="#20262c" strokeWidth="1.2" strokeDasharray="2 2" />
      <rect x="84" y="1" width="92" height="3.4" rx="1.6" fill={roar ? "#ffb27a" : "#dfe3e6"} style={{ transition: "fill 1.4s ease" }} />
      {on && (
        <g className="lc-flame" style={{ transformOrigin: "130px 42px" }}>
          {roar
            ? <path d="M124 43 C114 30 118 16 96 7 Q130 3 164 7 C142 16 146 30 136 43 Z" fill="url(#lcbnOuter)" />
            : <path d="M124.5 43 C119 34 124 24 130 14 C136 24 141 34 135.5 43 Z" fill="url(#lcbnOuter)" />}
          <path d={roar ? "M125.5 43 C124 34 127 26 130 19 C133 26 136 34 134.5 43 Z" : "M126 43 C125.5 38 128 33 130 29 C132 33 134.5 38 134 43 Z"} fill="url(#lcbnInner)" />
        </g>
      )}
      {/* Barrel, air collar, gas inlet and base */}
      <rect x="124" y="43" width="12" height="24" fill="url(#lcbnSteel)" />
      <rect x="122.5" y="42" width="15" height="2.6" rx="1" fill="#a8b2bb" />
      <rect x="121.5" y="54" width="17" height="8" rx="1.5" fill="url(#lcbnBrass)" />
      <ellipse cx="130" cy="58" rx={roar ? 3 : 1.6} ry="2.4" fill="#1a1206" />
      <path d="M138 65 H156 Q164 65 170 69 T196 73" fill="none" stroke="#b4532a" strokeWidth="4" strokeLinecap="round" />
      <path d="M104 74 Q106 67 120 66 H140 Q154 67 156 74 Z" fill="url(#lcbnSteel)" />
    </svg>
  );
}

/* ═══ HERO REACTION CHAMBER (Stitch Obsidian Cyber-Alchemy Ultra-Realistic Simulator) ═══ */
function HeroReactionChamber(props) {
  var bench = props.bench;
  var removeItem = props.removeItem;
  var addItem = props.addItem;
  var clearAll = props.clearAll || function(){ bench.slice().forEach(function(b){ removeItem(b.id); }); };
  var reaction = props.reaction;
  var potentialReaction = props.potentialReaction;
  var running = props.running;
  var done = props.done;
  var result = props.result;
  var heat = props.heat;
  var setHeat = props.setHeat;
  var runExperiment = props.runExperiment;
  var T = props.T;
  var setShowScientistID = props.setShowScientistID;
  var setShowMegaFX = props.setShowMegaFX;
  var startTimed = props.startTimed;
  var timedActive = props.timedActive;
  var setTab = props.setTab;

  var [stirRpm, setStirRpm] = useState(950);
  var [burnerState, setBurnerState] = useState(heat ? "roar" : "off");
  var [isDarkRoom, setIsDarkRoom] = useState(false);
  var [dropKey, setDropKey] = useState(0);
  var [sodiumFlash, setSodiumFlash] = useState(false);
  var [showFullInventory, setShowFullInventory] = useState(false);
  var [guidedCompat, setGuidedCompat] = useState(function() {
    try {
      var saved = localStorage.getItem("labcraft_guided_compat");
      return saved === null ? true : saved === "true";
    } catch (e) { return true; }
  });
  var toggleGuidedCompat = function() {
    var next = !guidedCompat;
    setGuidedCompat(next);
    try { localStorage.setItem("labcraft_guided_compat", String(next)); } catch (e) {}
    playTick();
    triggerHaptic("tick");
    if (props.showToast) props.showToast(next ? "Guided Mode ON — compatible partners glow!" : "Free Mix ON — all chemicals unlocked");
  };

  // Build compatibility map for the currently selected 1st chemical
  var compatMap = useMemo(function() {
    var map = {};
    if (bench.length !== 1) return map;
    var firstId = bench[0].id;
    RXN.forEach(function(rxn) {
      if (rxn.r.indexOf(firstId) === -1) return;
      var partnerId = rxn.r[0] === firstId ? rxn.r[1] : rxn.r[0];
      var existing = map[partnerId];
      if (!existing || (existing.needsHeat && !rxn.needsHeat)) {
        map[partnerId] = { needsHeat: !!rxn.needsHeat, rxn: rxn };
      }
    });
    return map;
  }, [bench]);
  var compatCount = useMemo(function() { return Object.keys(compatMap).length; }, [compatMap]);

  // Sort compatible reagents to top when 1 chemical is selected in Guided Mode
  var sortedItems = useMemo(function() {
    if (bench.length !== 1 || !guidedCompat) return ITEMS;
    var firstId = bench[0].id;
    return ITEMS.slice().sort(function(a, b) {
      var aScore = a.id === firstId ? 2 : (compatMap[a.id] ? 1 : 0);
      var bScore = b.id === firstId ? 2 : (compatMap[b.id] ? 1 : 0);
      return bScore - aScore;
    });
  }, [bench, guidedCompat, compatMap]);

  // Sync burnerState with heat
  useEffect(function() {
    if (!heat && burnerState !== "off") setBurnerState("off");
    else if (heat && burnerState === "off") setBurnerState("roar");
  }, [heat]);

  // Liquid color resolution
  var fluidColor = useMemo(function() {
    if (result && result.color) return result.color;
    if (reaction && reaction.color) return reaction.color;
    if (bench.length === 2) return bench[0].color || "#00e5ff";
    if (bench.length === 1) return bench[0].color || "#00e5ff";
    return "#00e5ff";
  }, [bench, result, reaction]);

  // Real-time Temperature
  var currentTemp = useMemo(function() {
    var base = 25.0;
    if (burnerState === "low") base += 44.5;
    else if (burnerState === "roar") base += 79.2;
    if (result && result.temp === "exo") base += 53.4;
    else if (result && result.temp === "endo") base -= 15.2;
    else if (reaction && reaction.temp === "exo" && running) base += 35.0;
    return Math.max(9.2, base);
  }, [burnerState, result, reaction, running]);

  // Real-time pH
  var currentPH = useMemo(function() {
    if (result && result.pH !== null && result.pH !== undefined) return result.pH;
    var hasAcid = bench.some(function(it){ return it.tag === "Acid" || it.id === "hcl" || it.id === "h2so4" || it.id === "hno3"; });
    var hasBase = bench.some(function(it){ return it.tag === "Base" || it.id === "naoh" || it.id === "koh" || it.id === "nh3"; });
    if (hasAcid && hasBase) return 6.8;
    if (hasAcid) return 1.8;
    if (hasBase) return 13.2;
    return 7.0;
  }, [bench, result]);

  var phStatus = useMemo(function() {
    if (currentPH < 3.0) return "Strong acid";
    if (currentPH < 6.5) return "Weak acid";
    if (currentPH <= 7.5) return "Neutral";
    if (currentPH <= 11.5) return "Weak base";
    return "Strong base";
  }, [currentPH]);

  var phColor = useMemo(function() {
    if (currentPH < 3) return "#ff1744";
    if (currentPH < 6.5) return "#ff9100";
    if (currentPH <= 7.5) return "#00e5ff";
    if (currentPH <= 11.5) return "#00e676";
    return "#d500f9";
  }, [currentPH]);

  var tempStatus = useMemo(function() {
    if (currentTemp > 98) return "Boiling";
    if (currentTemp > 65) return "Hot";
    if (currentTemp > 35) return "Warm";
    if (currentTemp < 18) return "Cold";
    return "Room temp";
  }, [currentTemp]);

  var pressure = useMemo(function() {
    var p = 1.028;
    if (burnerState === "roar") p += 0.082;
    if (running) p += 0.125;
    if (sodiumFlash) p += 0.280;
    return p.toFixed(3);
  }, [burnerState, running, sodiumFlash]);

  var enthalpyText = useMemo(function() {
    if (result && result.temp === "exo") return "-284 kJ/mol";
    if (result && result.temp === "endo") return "+62 kJ/mol";
    if (reaction && reaction.temp === "exo") return "-180 kJ/mol";
    return "0 kJ/mol";
  }, [result, reaction]);

  var enthalpyBadge = useMemo(function() {
    if (result && result.temp === "exo") return "EXOTHERMIC";
    if (result && result.temp === "endo") return "ENDOTHERMIC";
    if (reaction && reaction.temp === "exo") return "EXOTHERMIC";
    return "NOMINAL";
  }, [result, reaction]);

  var reactionExtent = useMemo(function() {
    if (done) return "100.0%";
    if (running) return "68.4%";
    if (bench.length === 2 && reaction) return "READY";
    if (bench.length === 1) return "50.0%";
    return "0.0%";
  }, [done, running, bench, reaction]);

  // Quick dispense
  var handleArmReagent = function(reagentId) {
    var item = ITEMS.find(function(it){ return it.id === reagentId; });
    if (!item) return;
    addItem(item, true);
    setDropKey(function(k){ return k + 1; });
    playPlop();
    triggerHaptic("react");
  };

  var handleSqueezeDropper = function() {
    setDropKey(function(k){ return k + 1; });
    playPlop();
    triggerHaptic("tick");
  };

  var isNaInBench = bench.some(function(it){ return it.id === "na"; });

  var handleDropSodium = function() {
    if (bench.some(function(it){ return it.id === "na"; })) {
      removeItem("na");
      playTick();
      triggerHaptic("tick");
      return;
    }
    setSodiumFlash(true);
    playFizz();
    triggerHaptic("explode");
    setTimeout(function() {
      playExplode();
      triggerHaptic("explode");
    }, 280);
    setTimeout(function() {
      setSodiumFlash(false);
    }, 900);
    var naItem = ITEMS.find(function(it){ return it.id === "na"; });
    if (naItem && !bench.some(function(it){ return it.id === "na"; })) {
      addItem(naItem, true);
    }
  };

  var handleBurnerChange = function(state) {
    setBurnerState(state);
    if (state === "off") {
      setHeat(false);
    } else {
      setHeat(true);
      playFlameCrackle();
      triggerHaptic("tick");
    }
  };

  // Fluid height & Stir calculations
  var fluidMl = bench.length === 0 ? 150 : bench.length === 1 ? 230 : (running || done) ? 320 : 300;
  var stirDuration = stirRpm <= 0 ? 0 : Math.max(0.06, 0.8 - (stirRpm / 1800) * 0.74);
  var rxNow = result || (running ? reaction : null);
  var look = useMemo(function() { return getVesselLook(bench, rxNow, running || done); }, [bench, rxNow, running, done]);

  // Background atmosphere radial glow
  var ambientBg = useMemo(function() {
    if (sodiumFlash) return "radial-gradient(circle at 50% 60%, rgba(239,68,68,0.55) 0%, rgba(245,158,11,0.3) 50%, transparent 80%)";
    if (isDarkRoom) return "radial-gradient(circle at 50% 60%, rgba(5,231,119,0.5) 0%, rgba(0,229,255,0.35) 40%, transparent 80%)";
    if (burnerState === "roar") return "radial-gradient(circle at 50% 60%, rgba(245,158,11,0.16) 0%, rgba(148,178,200,0.12) 45%, transparent 78%)";
    return "radial-gradient(ellipse at 50% 38%, rgba(148,178,200,0.20) 0%, rgba(60,84,104,0.10) 45%, transparent 78%)";
  }, [sodiumFlash, isDarkRoom, burnerState]);

    // Reaction effect detectors (Smoke, Fire, Steam, Boiling)
  var isExothermic = (result && result.temp === "exo") || (reaction && reaction.temp === "exo");
  var isViolent = (result && (result.type === "violent" || result.anim === "explode" || result.type === "combustion")) || 
                  (reaction && (reaction.type === "violent" || reaction.anim === "explode" || reaction.type === "combustion")) ||
                  sodiumFlash;
  var isGasReaction = (result && (result.type === "gas_evolution" || result.anim === "fizz")) ||
                      (reaction && (reaction.type === "gas_evolution" || reaction.anim === "fizz"));
  var isBoiling = burnerState === "roar" || currentTemp >= 95;
  // "explode" is also used for lively foaming, so only show fire where something really burns
  var burns = !!rxNow && (rxNow.type === "combustion" || rxNow.type === "violent" || /fire|flame|burn|ignit|spark|thermite/i.test(rxNow.name + " " + rxNow.eq));
  var isFlaming = (running && burns) || sodiumFlash;

  // Dynamic Chemical Vapor / Smoke Profiling
  var rxnName = (result && result.name) || (reaction && reaction.name) || "";
  var rxnEq = (result && result.eq) || (reaction && reaction.eq) || "";
  var isNO2 = rxnName.indexOf("NO2") !== -1 || rxnEq.indexOf("NO2") !== -1 || (bench.some(function(b){return b.id==="cu";}) && bench.some(function(b){return b.id==="hno3";}));
  var isPurpleVapor = rxnName.indexOf("purple") !== -1 || rxnEq.indexOf("purple") !== -1 || (bench.some(function(b){return b.id==="k";}) && bench.some(function(b){return b.id==="i2";}));

  // CO2 and H2 are invisible: only coloured gas, real fumes, fire and steam are drawn
  var hasFumes = isNO2 || isPurpleVapor || burns || /smoke|fume|vapou?r/i.test(rxnName);
  var isSmoking = (running && hasFumes) || isBoiling || sodiumFlash;

  var reactionEffectNotice = useMemo(function() {
    if (isFlaming) return { icon: "🔥", text: "Violent reaction: flame and sparks!", color: "#ff3d00", bg: "rgba(255,61,0,0.2)" };
    if (isNO2 && isSmoking) return { icon: "☣️", text: "Toxic red-brown NO₂ gas!", color: "#fb923c", bg: "rgba(180,83,9,0.25)" };
    if (isPurpleVapor && isSmoking) return { icon: "✨", text: "Purple iodine vapour!", color: "#c084fc", bg: "rgba(192,132,252,0.25)" };
    if (running && isExothermic && !isGasReaction) return { icon: "💨", text: "Giving off heat", color: "#00e5ff", bg: "rgba(0,229,255,0.2)" };
    if (running && isGasReaction) return { icon: "⚗️", text: "Gas bubbling off", color: "#00e676", bg: "rgba(0,230,118,0.2)" };
    if (isBoiling) return { icon: "♨️", text: "Boiling: steam rising", color: "#facc15", bg: "rgba(250,204,21,0.2)" };
    return null;
  }, [isFlaming, isNO2, isPurpleVapor, isSmoking, isExothermic, isGasReaction, isBoiling]);

  return (
    <div data-dark="1" style={{ background: isDarkRoom ? "#04050a" : "#070913", color: "#e1e1f1", minHeight: "100%", position: "relative", paddingBottom: 16 }} className="bg-cyber-grid">
      
      {/* ── 1. TOP STATUS BAR (Hidden when embedded under LabCraft unified header) ── */}
      {!props.hideTopBar && (
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, padding: "10px 12px", background: "rgba(5,8,17,0.88)", borderBottom: "1px solid rgba(56,189,248,0.18)", backdropFilter: "blur(16px)", position: "sticky", top: 0, zIndex: 40 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1 }}>
          <div style={{ width: 32, height: 32, flexShrink: 0, borderRadius: 9, background: "rgba(0,229,255,0.12)", border: "1px solid rgba(0,229,255,0.4)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <LabIcon name="flask" size={17} color="#38bdf8" glow="rgba(56,189,248,0.45)" />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 900, letterSpacing: "-0.01em", color: "#e0f2fe", display: "flex", alignItems: "center", gap: 5, fontFamily: "inherit", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              <span>LAB CRAFT</span>
              <span className="font-mono" style={{ fontSize: 11, color: "rgba(255,255,255,0.45)", fontWeight: 600 }}>v3.4</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "#00e676", letterSpacing: "0.06em", fontWeight: 700, whiteSpace: "nowrap" }}>
              <span style={{ width: 6, height: 6, flexShrink: 0, borderRadius: "50%", background: "#00e676", boxShadow: "0 0 6px #00e676", display: "inline-block", animation: "pulse 1.4s infinite" }}></span>
              <span>{props.isPro ? "PRO AD-FREE LAB" : "SIMULATOR ONLINE"}</span>
            </div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
          {props.career && (function() {
            var rk = getRankForXP(props.career.xp);
            return (
              <span className="font-mono tabular-nums" title={rk.current.title + " (" + props.career.xp + " XP)"} style={{ padding: "4px 6px", borderRadius: 7, fontSize: 11, fontWeight: 900, background: rk.current.bg, border: "1px solid " + rk.current.color + "66", color: rk.current.color, display: "flex", alignItems: "center", gap: 3 }}>
                <span>{rk.current.badge}</span>
                <span>Lv{rk.current.level}</span>
              </span>
            );
          })()}
          {props.togglePPE && (
            <button onClick={props.togglePPE} title="Toggle PPE Safety Shield & Goggles" style={{ padding: "5px 7px", borderRadius: 7, fontSize: 11, fontWeight: 900, background: props.ppeEnabled ? "rgba(0,230,118,0.16)" : "rgba(239,68,68,0.14)", border: "1px solid " + (props.ppeEnabled ? "#00e676" : "#ef4444"), color: props.ppeEnabled ? "#00e676" : "#f87171", cursor: "pointer", display: "flex", alignItems: "center", gap: 2 }}>
              <span>🥽</span> <span>{props.ppeEnabled ? "PPE" : "OFF"}</span>
            </button>
          )}
          <button onClick={function(){ setShowScientistID(true); playBeep("tick"); }} style={{ padding: "5px 7px", borderRadius: 7, fontSize: 11, fontWeight: 800, background: "rgba(56,189,248,0.12)", border: "1px solid rgba(56,189,248,0.38)", color: "#38bdf8", cursor: "pointer", display: "flex", alignItems: "center", gap: 3 }}>
            <LabIcon name="idcard" size={13} color="#38bdf8" /> <span>ID</span>
          </button>
          <button onClick={function(){ setShowMegaFX(true); playBeep("tick"); }} style={{ padding: "5px 7px", borderRadius: 7, fontSize: 11, fontWeight: 800, background: "rgba(244,63,94,0.14)", border: "1px solid rgba(244,63,94,0.45)", color: "#fb7185", cursor: "pointer", display: "flex", alignItems: "center", gap: 3 }}>
            <LabIcon name="megafx" size={13} color="#fb7185" /> <span>FX</span>
          </button>
          <button
            onClick={function(){ if (props.onOpenPro) props.onOpenPro(); playBeep("tick"); }}
            style={{
              padding: "5px 8px", borderRadius: 7, fontSize: 11, fontWeight: 900, cursor: "pointer",
              background: props.isPro ? "linear-gradient(135deg,rgba(0,230,118,0.22),rgba(56,189,248,0.18))" : "linear-gradient(135deg,rgba(251,191,36,0.2),rgba(245,158,11,0.16))",
              border: props.isPro ? "1px solid #00e676" : "1px solid #fbbf24",
              color: props.isPro ? "#00e676" : "#fbbf24",
              display: "flex", alignItems: "center", gap: 3
            }}
          >
            <LabIcon name="crown" size={13} color={props.isPro ? "#00e676" : "#fbbf24"} /> <span>{props.isPro ? "VIP" : "PRO"}</span>
          </button>
        </div>
      </div>
      )}

      {/* ── 2. QUICK-DISPENSE REAGENT DOCK ── */}
      <div style={{ padding: "8px 12px", background: "rgba(18,21,32,0.92)", borderBottom: "1px solid rgba(0,229,255,0.16)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 6, fontSize: 11, letterSpacing: "0.06em", color: "rgba(255,255,255,0.6)", fontWeight: 700 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 4, color: "#00e5ff", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            <span>🧪</span>
            <span>{bench.length === 1 && guidedCompat ? ("MATCHES FOR " + bench[0].name.toUpperCase()) : "QUICK-DISPENSE DOCK"}</span>
          </span>
          <button
            onClick={toggleGuidedCompat}
            title="Toggle Guided Compatibility Mode vs Free Mix"
            style={{
              flexShrink: 0, minHeight: 24, padding: "2px 8px", borderRadius: 999,
              fontSize: 11, fontWeight: 900, cursor: "pointer", fontFamily: "inherit",
              letterSpacing: "0.03em", whiteSpace: "nowrap",
              background: guidedCompat ? "rgba(0,230,118,0.16)" : "rgba(148,163,184,0.16)",
              border: "1px solid " + (guidedCompat ? "rgba(0,230,118,0.55)" : "rgba(148,163,184,0.38)"),
              color: guidedCompat ? "#00e676" : "#cbd5e1",
              boxShadow: guidedCompat ? "0 0 10px rgba(0,230,118,0.2)" : "none"
            }}
          >
            {guidedCompat ? "✨ Guided ON" : "🧪 Free Mix"}
          </button>
        </div>
        <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4 }}>
          {/* Reagents Grid in Dock */}
          {[
            { id: "hcl", name: "HCl 37%", sub: "CONC.", color: "#fbbf24", bg: "linear-gradient(to top,#d97706,#fbbf24)", border: "rgba(245,158,11,0.45)", icon: "💧", height: "75%" },
            { id: "naoh", name: "NaOH 10M", sub: "ALKALI", color: "#00e5ff", bg: "linear-gradient(to top,#0097a7,#00e5ff)", border: "rgba(0,229,255,0.45)", icon: "💧", height: "80%" },
            { id: "kmno4", name: "KMnO₄ 0.5M", sub: "CRYSTAL", color: "#c084fc", bg: "linear-gradient(to top,#581c87,#c084fc)", border: "rgba(168,85,247,0.5)", icon: "💧", height: "65%" },
            { id: "luminol", name: "Luminol", sub: "GLOW", color: "#05e777", bg: "linear-gradient(to top,#065f46,#05e777)", border: "rgba(5,231,119,0.45)", icon: "✨", height: "60%" },
            { id: "na", name: "Na Metal", sub: "PELLET", color: "#f87171", bg: "linear-gradient(135deg,#94a3b8,#f8fafc)", border: "rgba(239,68,68,0.5)", icon: "💥", isMetal: true }
          ].map(function(r) {
            var isLoaded = bench.some(function(b){ return b.id === r.id; });
            var compatInfo = (!isLoaded && bench.length === 1) ? compatMap[r.id] : null;
            var isCompat = !!compatInfo;
            var isLocked = !isLoaded && bench.length === 1 && guidedCompat && !isCompat;
            var compatColor = compatInfo && compatInfo.needsHeat ? "#fbbf24" : "#00e676";
            return (
              <div
                key={r.id}
                style={{
                  position: "relative",
                  minWidth: 100,
                  background: isCompat ? (compatInfo.needsHeat ? "rgba(42,30,10,0.94)" : "rgba(8,36,28,0.94)") : "rgba(17,19,29,0.9)",
                  border: isLoaded ? "1.5px solid #ef4444" : isCompat ? ("1.5px solid " + compatColor) : isLocked ? "1px solid rgba(148,163,184,0.16)" : ("1px solid " + r.border),
                  borderRadius: 8, padding: "6px 7px",
                  display: "flex", flexDirection: "column", gap: 4,
                  opacity: isLocked ? 0.34 : 1,
                  filter: isLocked ? "grayscale(0.75)" : "none",
                  transition: "opacity 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease",
                  transform: isCompat ? "translateY(-1px)" : "none",
                  boxShadow: isLoaded ? "0 0 10px rgba(239,68,68,0.3)" : isCompat ? ("0 0 14px " + compatColor + "66") : isLocked ? "none" : ("0 0 10px " + (r.color + "26"))
                }}
              >
                {/* Simple small Cross (✕) Button on Card Top Right when Selected */}
                {isLoaded && (
                  <button
                    onClick={function(e){ e.stopPropagation(); removeItem(r.id); playTick(); triggerHaptic("tick"); }}
                    title={"Remove " + r.name}
                    style={{
                      position: "absolute", top: -5, right: -5, width: 18, height: 18, borderRadius: "50%",
                      background: "#ef4444", color: "#fff", border: "1.5px solid #fff",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      fontSize: 11, fontWeight: 900, cursor: "pointer",
                      boxShadow: "0 2px 6px rgba(0,0,0,0.6)", zIndex: 10, padding: 0
                    }}
                  >
                    ✕
                  </button>
                )}

                {/* Compatible Reaction Pill Badge */}
                {isCompat && (
                  <span style={{
                    position: "absolute", top: -6, right: -4, zIndex: 9,
                    padding: "1px 5px", borderRadius: 999,
                    fontSize: 11, fontWeight: 900, letterSpacing: "0.04em",
                    background: compatColor, color: "#04120a",
                    boxShadow: "0 0 8px " + compatColor
                  }}>
                    {compatInfo.needsHeat ? "🔥 HEAT" : "✨ REACTS"}
                  </span>
                )}

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 11, fontWeight: 800, color: isLocked ? "#64748b" : r.color }}>{r.name}</span>
                  <span style={{ width: 6, height: 6, borderRadius: "50%", background: isCompat ? compatColor : isLocked ? "#475569" : r.color }}></span>
                </div>

                <div style={{ height: 34, background: "rgba(0,0,0,0.5)", borderRadius: 4, position: "relative", overflow: "hidden", border: "1px solid " + (isCompat ? compatColor + "88" : r.border), display: "flex", alignItems: r.isMetal ? "center" : "flex-end", justifyContent: r.isMetal ? "center" : "stretch", padding: r.isMetal ? 0 : 2 }}>
                  {r.isMetal ? (
                    <div style={{ width: 14, height: 14, borderRadius: 2, background: r.bg, transform: "rotate(15deg)", boxShadow: "0 0 8px rgba(255,255,255,0.7)" }}></div>
                  ) : (
                    <div style={{ width: "100%", height: r.height, background: r.bg, borderRadius: 2 }}></div>
                  )}
                  <span style={{ position: "absolute", inset: r.isMetal ? "auto 0 2px 0" : 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 800, color: r.isMetal ? "#94a3b8" : "#fff", textShadow: "0 0 4px #000" }}>{r.sub}</span>
                </div>

                <button
                  data-tour-id={"tour-reagent-" + r.id}
                  onClick={function(){
                    if (isLoaded) {
                      removeItem(r.id);
                      playTick();
                      triggerHaptic("tick");
                    } else if (isLocked) {
                      playTick();
                      triggerHaptic("tick");
                      if (props.showToast) props.showToast(r.name + " doesn't react with " + bench[0].name + " — try glowing ones!");
                    } else {
                      if (r.id === "na") handleDropSodium();
                      else handleArmReagent(r.id);
                    }
                  }}
                  style={{
                    width: "100%", padding: "6px 0", minHeight: 32,
                    background: isLoaded ? "rgba(239,68,68,0.2)" : isCompat ? (compatColor + "28") : isLocked ? "rgba(255,255,255,0.02)" : (r.id === "na" ? "rgba(239,68,68,0.2)" : "rgba(255,255,255,0.06)"),
                    border: isLoaded ? "1px solid #ef4444" : isCompat ? ("1px solid " + compatColor) : isLocked ? "1px solid rgba(148,163,184,0.2)" : ("1px solid " + r.color + "66"),
                    borderRadius: 4,
                    color: isLoaded ? "#f87171" : isCompat ? compatColor : isLocked ? "#64748b" : r.color,
                    fontSize: 11, fontWeight: 800, cursor: isLocked ? "not-allowed" : "pointer",
                    display: "flex", alignItems: "center", justifyContent: "center", gap: 3
                  }}
                >
                  <span>{isLocked ? "🚫" : (r.id === "na" ? "💥" : r.icon)}</span>
                  <span>{isLocked ? "NO RXN" : (r.id === "na" ? "DROP" : "ARM")}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Active Bench Reagent Tray (Showing currently picked reagents with prominent ✕ buttons) */}
      {bench.length === 0 && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "6px 12px", background: "rgba(56,189,248,0.05)", borderBottom: "1px dashed rgba(56,189,248,0.18)", fontSize: 11, color: "#94a3b8" }}>
          <span>🧪</span>
          <span>Vessel empty — tap <strong style={{ color: "#38bdf8" }}>ARM</strong> on 2 reagents above to mix</span>
        </div>
      )}
      {bench.length > 0 && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", flexWrap: "wrap", gap: 10, padding: "8px 14px", background: "rgba(0,229,255,0.08)", borderBottom: "1px solid rgba(0,229,255,0.2)" }}>
          <span style={{ fontSize: 11, fontWeight: 800, color: "rgba(255,255,255,0.6)", letterSpacing: "0.06em" }}>IN VESSEL:</span>
          {bench.map(function(item) {
            return (
              <div key={item.id} style={{ display: "flex", alignItems: "center", gap: 8, background: item.color + "22", border: "1.5px solid " + item.color, borderRadius: 20, padding: "4px 10px 4px 8px", boxShadow: "0 0 10px " + item.color + "44" }}>
                <span style={{ fontSize: 14 }}>{item.icon}</span>
                <span style={{ fontSize: 11, fontWeight: 900, color: item.color }}>{item.name}</span>
                <button
                  onClick={function(){ removeItem(item.id); playTick(); triggerHaptic("tick"); }}
                  title={"Remove " + item.name}
                  style={{
                    cursor: "pointer", width: 20, height: 20, borderRadius: "50%",
                    background: "#ef4444", border: "none", color: "#fff",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: 11, fontWeight: 900, marginLeft: 2,
                    boxShadow: "0 0 8px #ef4444", padding: 0
                  }}
                >
                  ✕
                </button>
              </div>
            );
          })}
          <button
            onClick={function(){ clearAll(); playTick(); }}
            style={{
              padding: "4px 10px", borderRadius: 16, background: "rgba(255,255,255,0.08)",
              border: "1px solid rgba(255,255,255,0.25)", color: "#e2e8f0", fontSize: 11,
              fontWeight: 800, cursor: "pointer", display: "flex", alignItems: "center", gap: 4
            }}
          >
            <span>🗑️</span>
            <span>CLEAR ALL</span>
          </button>
        </div>
      )}

      {/* ── 3. EPIC 75% REACTION CHAMBER (THE HERO EXPERIENCE + LABCRAFT VFX) ── */}
      <div style={{ position: "relative", width: "100%", minHeight: 445, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-start", overflow: "hidden", padding: "0 8px 6px" }}>
        
        {/* Dynamic Atmospheric Back-Glow */}
        <div style={{ position: "absolute", inset: 0, background: ambientBg, transition: "background 0.6s ease-out", pointerEvents: "none" }} />

        {/* Real-Time Volumetric Smoke, Sparks & Glowing Foam Canvas */}
        <LabCraftFXCanvas
          isSmoking={isSmoking}
          isFlaming={isFlaming}
          isBoiling={isBoiling}
          isExothermic={isExothermic}
          isGasReaction={isGasReaction}
          leftId={bench[0] && bench[0].id}
          rightId={bench[1] && bench[1].id}
          surfaceY={lcBeakerY(fluidMl)}
          foams={!!rxNow && (rxNow.anim === "foam_erupt" || rxNow.anim === "elephant_foam")}
          benchCount={bench.length}
          leftColor={bench[0] ? (LC_SOLUTION_COLORS[bench[0].id] || LC_SOLID_COLORS[bench[0].id] || LC_WATER) : LC_WATER}
          rightColor={bench[1] ? (LC_SOLUTION_COLORS[bench[1].id] || LC_SOLID_COLORS[bench[1].id] || LC_WATER) : LC_WATER}
          smokeColorHex={isNO2 ? "#a8430f" : isPurpleVapor ? "#a855f7" : "#cfd6dc"}
          running={running}
        />

        {/* Dual Tilted Glass Test Tubes + Reagent Formula Pills (centered rig aligned with pouring streams) */}
        <div style={{ position: "absolute", top: 8, left: "50%", transform: "translateX(-50%)", width: "100%", maxWidth: 420, height: 110, pointerEvents: "none", zIndex: 29, display: "flex", justifyContent: "space-between", padding: "0 10px" }}>
          {/* Left Tilted Test Tube */}
          <div style={{ position: "relative", width: 130, height: 90 }}>
            <div style={{
              position: "absolute", top: 18, left: -10, width: 112, height: 24,
              transform: "rotate(26deg)",
              borderRadius: "12px 4px 4px 12px",
              border: "1.4px solid rgba(232,244,250,0.62)",
              background: "linear-gradient(to bottom, rgba(255,255,255,0.34), rgba(255,255,255,0.05) 32%, rgba(255,255,255,0.03) 70%, rgba(255,255,255,0.16))",
              boxShadow: "0 5px 12px rgba(0,0,0,0.45)",
              overflow: "hidden",
              display: "flex", alignItems: "center", justifyContent: "flex-end", paddingRight: 6
            }}>
              <div key={bench[0] ? bench[0].id : "none"} style={{ width: "68%", height: "72%", borderRadius: 8, transformOrigin: "100% 50%", animation: bench[0] ? "tubeDrain 1.3s ease-in both" : "none", background: bench[0] ? (LC_SOLUTION_COLORS[bench[0].id] || LC_SOLID_COLORS[bench[0].id] || LC_WATER) : "transparent", opacity: 0.72 }} />
            </div>
            {bench[0] && (
              <div style={{ position: "absolute", top: 64, left: 6, background: "rgba(9,13,24,0.94)", border: "1px solid " + (bench[0].color || "#38bdf8"), borderRadius: 10, padding: "4px 10px", textAlign: "center" }}>
                <div style={{ fontSize: 11, fontWeight: 900, color: "#fff" }}>{bench[0].sym || bench[0].name}</div>
                <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 700 }}>{bench[0].tag}</div>
              </div>
            )}
          </div>

          {/* Right Tilted Test Tube */}
          <div style={{ position: "relative", width: 130, height: 90 }}>
            <div style={{
              position: "absolute", top: 18, right: -10, width: 112, height: 24,
              transform: "rotate(-26deg)",
              borderRadius: "4px 12px 12px 4px",
              border: "1.4px solid rgba(232,244,250,0.62)",
              background: "linear-gradient(to bottom, rgba(255,255,255,0.34), rgba(255,255,255,0.05) 32%, rgba(255,255,255,0.03) 70%, rgba(255,255,255,0.16))",
              boxShadow: "0 5px 12px rgba(0,0,0,0.45)",
              overflow: "hidden",
              display: "flex", alignItems: "center", justifyContent: "flex-start", paddingLeft: 6
            }}>
              <div key={bench[1] ? bench[1].id : "none"} style={{ width: "68%", height: "72%", borderRadius: 8, transformOrigin: "0 50%", animation: bench[1] ? "tubeDrain 1.3s ease-in both" : "none", background: bench[1] ? (LC_SOLUTION_COLORS[bench[1].id] || LC_SOLID_COLORS[bench[1].id] || LC_WATER) : "transparent", opacity: 0.72 }} />
            </div>
            {bench[1] && (
              <div style={{ position: "absolute", top: 64, right: 6, background: "rgba(9,13,24,0.94)", border: "1px solid " + (bench[1].color || "#a855f7"), borderRadius: 10, padding: "4px 10px", textAlign: "center" }}>
                <div style={{ fontSize: 11, fontWeight: 900, color: "#fff" }}>{bench[1].sym || bench[1].name}</div>
                <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 700 }}>{bench[1].tag}</div>
              </div>
            )}
          </div>
        </div>

        {/* Non-Overlapping Tactical Telemetry Strip (Zero collision with beaker sensors on mobile) */}
        <div style={{ position: "relative", zIndex: 32, width: "100%", maxWidth: 380, display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 5, padding: "0 6px", marginTop: 6, marginBottom: 4, order: 5, pointerEvents: "none" }}>
          <div style={{ background: "rgba(11,14,24,0.92)", border: "1px solid rgba(245,158,11,0.4)", borderRadius: 8, padding: "4px 5px", textAlign: "center" }}>
            <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 700, whiteSpace: "nowrap" }}>TYPE</div>
            <div style={{ fontSize: 11, fontWeight: 900, color: enthalpyBadge === "EXOTHERMIC" ? "#fbbf24" : enthalpyBadge === "ENDOTHERMIC" ? "#38bdf8" : "#00e676", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {enthalpyBadge === "NOMINAL" ? "Ready" : (enthalpyBadge === "EXOTHERMIC" ? "EXO" : enthalpyBadge === "ENDOTHERMIC" ? "ENDO" : enthalpyBadge)}
            </div>
          </div>

          <div style={{ background: "rgba(11,14,24,0.92)", border: "1px solid rgba(0,229,255,0.4)", borderRadius: 8, padding: "4px 5px", textAlign: "center" }}>
            <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 700, whiteSpace: "nowrap" }}>PRESSURE</div>
            <div style={{ fontSize: 11, fontWeight: 900, color: "#e2e8f0", whiteSpace: "nowrap" }}>
              {pressure} atm
            </div>
          </div>

          <div style={{ background: "rgba(11,14,24,0.92)", border: "1px solid rgba(249,115,22,0.45)", borderRadius: 8, padding: "4px 5px", textAlign: "center" }}>
            <div style={{ fontSize: 11, color: "#fdba74", fontWeight: 700, whiteSpace: "nowrap" }}>ΔH HEAT</div>
            <div style={{ fontSize: 11, fontWeight: 900, color: result && result.temp === "exo" ? "#fbbf24" : "#38bdf8", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {enthalpyText}
            </div>
          </div>

          <div style={{ background: "rgba(11,14,24,0.92)", border: "1px solid rgba(56,189,248,0.42)", borderRadius: 8, padding: "4px 5px", textAlign: "center" }}>
            <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 700, whiteSpace: "nowrap" }}>TEMP</div>
            <div style={{ fontSize: 11, fontWeight: 900, color: currentTemp > 65 ? "#fb923c" : "#38bdf8", whiteSpace: "nowrap" }}>
              {currentTemp.toFixed(1)}°C
            </div>
          </div>
        </div>

        {/* Glass dropper with rubber bulb */}
        <div style={{ position: "absolute", top: 0, left: "50%", transform: "translateX(-50%)", zIndex: 25, display: "flex", flexDirection: "column", alignItems: "center", pointerEvents: "none" }}>
          <div style={{ width: 17, height: 25, background: "linear-gradient(to right,#4a1414,#b5443c 35%,#571717)", borderRadius: "10px 10px 4px 4px" }} />
          <div style={{ width: 8, height: 34, background: "linear-gradient(to right,rgba(255,255,255,0.55),rgba(255,255,255,0.08) 40%,rgba(255,255,255,0.35))", border: "1px solid rgba(235,246,252,0.6)", borderTop: "none", clipPath: "polygon(0 0,100% 0,100% 70%,68% 100%,32% 100%,0 70%)" }} />
          <div key={dropKey} style={{ width: 5, height: 7, borderRadius: "50% 50% 50% 50% / 65% 65% 35% 35%", background: look.liquid, animation: dropKey > 0 ? "dropFall 0.75s cubic-bezier(0.55, 0.055, 0.675, 0.19) both" : "none", opacity: dropKey > 0 ? undefined : 0 }} />
        </div>

        {/* ── BEAKER, TRIPOD AND BURNER ── */}
        <div style={{ position: "relative", width: "100%", maxWidth: 420, marginTop: 84, display: "flex", flexDirection: "column", alignItems: "center", zIndex: 10 }}>
          <div style={{ width: "min(220px, calc(100% - 140px))", filter: sodiumFlash ? "brightness(1.6)" : "none", position: "relative" }}>
            <RealisticBeaker look={look} ml={fluidMl} stirRpm={stirRpm} stirDuration={stirDuration} temp={currentTemp} settled={done} />
          </div>

          {/* Sensor readouts sit beside the glass, never on top of the liquid */}
          <div style={{ position: "absolute", top: 74, left: 0, width: 66, textAlign: "center", pointerEvents: "none" }}>
            <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 700 }}>pH meter</div>
            <div className="tabular-nums" style={{ fontSize: 17, fontWeight: 900, color: phColor, lineHeight: 1.2 }}>{currentPH.toFixed(1)}</div>
            <div style={{ fontSize: 11, color: "#cbd5e1", fontWeight: 700, lineHeight: 1.2 }}>{phStatus}</div>
          </div>
          <div style={{ position: "absolute", top: 74, right: 0, width: 66, textAlign: "center", pointerEvents: "none" }}>
            <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 700 }}>Temp</div>
            <div className="tabular-nums" style={{ fontSize: 17, fontWeight: 900, color: currentTemp > 65 ? "#fb923c" : "#e2e8f0", lineHeight: 1.2 }}>{currentTemp.toFixed(0)}°C</div>
            <div style={{ fontSize: 11, color: "#cbd5e1", fontWeight: 700, lineHeight: 1.2 }}>{tempStatus}</div>
          </div>

          <div style={{ width: "min(260px, calc(100% - 100px))", marginTop: -1 }}>
            <div style={{ position: "absolute", left: -8, right: -8, height: 34, marginTop: "clamp(48px, 17vw, 68px)", background: "linear-gradient(to bottom,#39424c,#20272f 12%,#12171d)", borderTop: "1px solid rgba(200,214,226,0.35)" }} />
            <div style={{ position: "relative" }}>
            <RealisticBurner state={burnerState} />
            </div>
          </div>

          {reactionEffectNotice && (
            <div style={{ position: "relative", zIndex: 38, marginTop: 6, marginBottom: 2, display: "flex", alignItems: "center", gap: 6, padding: "4px 12px", borderRadius: 16, background: reactionEffectNotice.bg, border: "1px solid " + reactionEffectNotice.color }}>
              <span style={{ fontSize: 13 }}>{reactionEffectNotice.icon}</span>
              <span style={{ fontSize: 11, fontWeight: 800, color: reactionEffectNotice.color }}>
                {reactionEffectNotice.text}
              </span>
            </div>
          )}

          {/* Glowing LabCraft Live Equation Pill */}
          {(rxnEq || bench.length > 0) && (
            <div style={{ position: "relative", marginTop: 10, marginBottom: 2, padding: "6px 14px", borderRadius: 16, background: "rgba(8,14,28,0.94)", border: "1.5px solid rgba(0,229,255,0.65)", maxWidth: "96%", textAlign: "center" }}>
              <span style={{ fontSize: 12, fontWeight: 900, color: "#f8fafc", letterSpacing: "0.03em" }}>
                {rxnEq ? rxnEq : bench.map(function(b){ return b.sym || b.name; }).join(" + ") + " → ?"}
              </span>
            </div>
          )}

        </div>

      </div>

      {/* ── 4. TACTILE BOTTOM BENCH CONTROLS ── */}
      <div style={{ margin: "8px 12px 0", padding: "10px", background: "rgba(15,17,26,0.96)", border: "1px solid rgba(0,229,255,0.28)", borderRadius: 12, display: "flex", flexDirection: "column", gap: 8 }}>
        
        {/* Row 1: Fast Reaction Trigger Buttons */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {/* Squeeze Dropper Trigger */}
          <button onClick={handleSqueezeDropper} style={{ position: "relative", overflow: "hidden", background: "linear-gradient(135deg,rgba(0,229,255,0.18),rgba(5,231,119,0.14))", border: "1.5px solid #00e5ff", borderRadius: 8, padding: "8px 10px", display: "flex", alignItems: "center", gap: 8, cursor: "pointer", boxShadow: "0 0 16px rgba(0,229,255,0.25)" }}>
            <span style={{ fontSize: 20 }}>💧</span>
            <div style={{ textAlign: "left" }}>
              <div style={{ fontSize: 11, fontWeight: 900, color: "#00e5ff", whiteSpace: "nowrap" }}>ADD DROPS</div>
              <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600 }}>Inject +0.5 ml</div>
            </div>
          </button>

          {/* Drop Sodium Pellet Hazard Button */}
          <button onClick={handleDropSodium} style={{ position: "relative", overflow: "hidden", background: "linear-gradient(135deg,rgba(239,68,68,0.22),rgba(245,158,11,0.14))", border: "1.5px solid #ef4444", borderRadius: 8, padding: "8px 10px", display: "flex", alignItems: "center", gap: 8, cursor: "pointer", boxShadow: "0 0 16px rgba(239,68,68,0.25)" }}>
            <span style={{ fontSize: 20 }}>💥</span>
            <div style={{ textAlign: "left" }}>
              <div style={{ fontSize: 11, fontWeight: 900, color: "#f87171", letterSpacing: "0.04em" }}>DROP SODIUM</div>
              <div style={{ fontSize: 11, color: "#fca5a5", fontWeight: 700 }}>Exothermic!</div>
            </div>
          </button>
        </div>

        {/* Row 2: Flame & Stirrer Sliders / Modifiers */}
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 8, background: "rgba(11,14,24,0.75)", padding: "8px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.08)" }}>
          {/* Bunsen 3-State Toggle */}
          <div style={{ display: "flex", flexDirection: "column", gap: 4, paddingRight: 6, borderRight: "1px solid rgba(255,255,255,0.08)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, fontWeight: 700, color: "#94a3b8" }}>
              <span style={{ whiteSpace: "nowrap" }}>🔥 BURNER</span>
              <span style={{ color: burnerState === "roar" ? "#00e5ff" : burnerState === "low" ? "#fbbf24" : "#94a3b8", fontWeight: 800 }}>
                {burnerState === "roar" ? "800°C" : burnerState === "low" ? "350°C" : "25°C"}
              </span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 3, background: "rgba(0,0,0,0.5)", padding: 2, borderRadius: 6 }}>
              <button onClick={function(){ handleBurnerChange("off"); }} style={{ padding: "4px 0", fontSize: 11, fontWeight: 800, borderRadius: 4, border: "none", cursor: "pointer", background: burnerState === "off" ? "#334155" : "transparent", color: burnerState === "off" ? "#fff" : "#94a3b8" }}>OFF</button>
              <button onClick={function(){ handleBurnerChange("low"); }} style={{ padding: "4px 0", fontSize: 11, fontWeight: 800, borderRadius: 4, border: "none", cursor: "pointer", background: burnerState === "low" ? "#f59e0b" : "transparent", color: burnerState === "low" ? "#000" : "#94a3b8" }}>LOW</button>
              <button data-tour-id="tour-burner-roar" onClick={function(){ handleBurnerChange("roar"); }} style={{ padding: "4px 0", fontSize: 11, fontWeight: 800, borderRadius: 4, border: "none", cursor: "pointer", background: burnerState === "roar" ? "#00e5ff" : "transparent", color: burnerState === "roar" ? "#000" : "#94a3b8", boxShadow: burnerState === "roar" ? "0 0 8px #00e5ff" : "none" }}>ROAR</button>
            </div>
          </div>

          {/* Stirrer Slider & Dark Room Toggle */}
          <div style={{ display: "flex", flexDirection: "column", gap: 4, paddingLeft: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, fontWeight: 700, color: "#94a3b8" }}>
              <span>🌀 STIRRER</span>
              <span style={{ color: "#a855f7", fontWeight: 800 }}>{stirRpm} RPM</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <input type="range" min="0" max="1200" step="50" value={stirRpm} onChange={function(e){ setStirRpm(parseInt(e.target.value, 10)); }} style={{ flex: 1, minWidth: 0, accentColor: "#00e5ff", cursor: "pointer" }} />
              <button onClick={function(){ setIsDarkRoom(!isDarkRoom); playBeep("tick"); }} title="Toggle Dark Room / Luminol Glow" style={{ padding: "3px 6px", borderRadius: 4, fontSize: 11, background: isDarkRoom ? "rgba(5,231,119,0.3)" : "rgba(255,255,255,0.08)", border: "1px solid " + (isDarkRoom ? "#05e777" : "rgba(255,255,255,0.2)"), color: isDarkRoom ? "#05e777" : "#cbd5e1", cursor: "pointer" }}>
                {isDarkRoom ? "💡" : "🌙"}
              </button>
            </div>
          </div>
        </div>

        {/* Reaction Status Hint Banner */}
        <div style={{ textAlign: "center", fontSize: 11, padding: "2px 0", minHeight: 16 }}>
          {bench.length === 0 && <span style={{ color: "#94a3b8" }}>💡 Tap any chemical above to inject into vessel</span>}
          {bench.length === 1 && (guidedCompat
            ? <span style={{ color: "#00e676", fontWeight: 800 }}>✨ {compatCount} compatible partner{compatCount === 1 ? "" : "s"} glowing — tap one to mix!</span>
            : <span style={{ color: "#94a3b8" }}>Pick one more chemical (Free Mix ON)</span>
          )}
          {bench.length === 2 && !reaction && !potentialReaction && <span style={{ color: "#f87171", fontWeight: 700 }}>⚠️ Incompatible Reagents — try different combo!</span>}
          {bench.length === 2 && !reaction && potentialReaction && potentialReaction.needsHeat && !heat && (
            <span style={{ color: "#fbbf24", fontWeight: 800, animation: "burnerPulse 1.2s infinite" }}>🔥 Reaction requires Heat! Switch Burner to ROAR</span>
          )}
          {bench.length === 2 && reaction && !running && !done && (
            <span style={{ color: "#00e676", fontWeight: 800 }}>✨ MATCH: {reaction.name}</span>
          )}
          {running && <span style={{ color: "#fbbf24", fontWeight: 800 }}>⚡ Reacting at {currentTemp.toFixed(1)}°C...</span>}
          {done && <span style={{ color: "#00e676", fontWeight: 800 }}>✅ Synthesis Complete!</span>}
        </div>

        {/* Primary Action Button: MIX & REACT */}
        <button
          data-tour-id="tour-btn-react"
          onClick={runExperiment}
          disabled={!reaction || running || done}
          style={{
            width: "100%", padding: "12px", minHeight: 44, border: "none", borderRadius: 8, fontSize: 13, fontWeight: 900, letterSpacing: "0.08em",
            fontFamily: "inherit", cursor: reaction && !running && !done ? "pointer" : "default",
            background: reaction && !running && !done ? "linear-gradient(135deg,#00e676,#00c853)" : "rgba(255,255,255,0.06)",
            color: reaction && !running && !done ? "#000" : "rgba(255,255,255,0.3)",
            boxShadow: reaction && !running && !done ? "0 0 20px rgba(0,230,118,0.5)" : "none",
            transition: "transform 0.2s ease, opacity 0.2s ease, background-color 0.2s ease, border-color 0.2s ease"
          }}
        >
          {running ? "REACTING..." : done ? "SYNTHESIS DONE" : reaction ? (reaction.needsHeat ? "HEAT & REACT 🔥" : "MIX & REACT") : (potentialReaction && potentialReaction.needsHeat && !heat ? "NEEDS HEAT (SWITCH BURNER TO ROAR)" : "SELECT 2 REAGENTS")}
        </button>

        {/* Collapsible Full Reagents Shelf Toggle */}
        <button
          onClick={function(){ setShowFullInventory(!showFullInventory); playTick(); }}
          style={{ padding: "6px", background: "rgba(255,255,255,0.03)", border: "1px dashed rgba(0,229,255,0.3)", borderRadius: 6, color: "#00e5ff", fontSize: 11, fontWeight: 800, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}
        >
          <span>{showFullInventory ? "▲ HIDE FULL INVENTORY" : ("▼ EXPAND ALL " + ITEMS.length + " CHEMICALS" + (bench.length === 1 && guidedCompat ? (" (" + compatCount + " MATCHES)") : ""))}</span>
        </button>
      </div>

      {/* ── EXPANDABLE FULL REAGENT INVENTORY GRID ── */}
      {showFullInventory && (
        <div style={{ margin: "6px 12px", padding: 10, background: "rgba(11,14,24,0.9)", border: "1px solid rgba(0,229,255,0.2)", borderRadius: 10 }}>
          {bench.length === 1 && (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 7, fontSize: 11, color: guidedCompat ? "#00e676" : "#94a3b8", fontWeight: 800 }}>
              <span>{guidedCompat ? ("✨ " + compatCount + " compatible partner" + (compatCount === 1 ? "" : "s") + " sorted to top") : "Free Mix: all chemicals unlocked"}</span>
              <button onClick={toggleGuidedCompat} style={{ background: "transparent", border: "none", color: "#38bdf8", fontSize: 11, fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}>
                {guidedCompat ? "Unlock All" : "Enable Guided"}
              </button>
            </div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 6, maxHeight: 230, overflowY: "auto" }}>
            {sortedItems.map(function(item) {
              var onB = !!bench.find(function(b){ return b.id === item.id; });
              var compatInfo = (!onB && bench.length === 1) ? compatMap[item.id] : null;
              var isCompat = !!compatInfo;
              var isLocked = !onB && bench.length === 1 && guidedCompat && !isCompat;
              var compatColor = compatInfo && compatInfo.needsHeat ? "#fbbf24" : "#00e676";
              return (
                <button
                  key={item.id}
                  onClick={function(){
                    if (onB) {
                      removeItem(item.id);
                      playTick();
                      triggerHaptic("tick");
                    } else if (isLocked) {
                      playTick();
                      triggerHaptic("tick");
                      if (props.showToast) props.showToast(item.name + " doesn't react with " + bench[0].name);
                    } else if (bench.length < 2) {
                      addItem(item);
                      playPlop();
                    }
                  }}
                  style={{
                    position: "relative",
                    background: onB ? "rgba(239,68,68,0.25)" : isCompat ? (compatInfo.needsHeat ? "rgba(42,30,10,0.8)" : "rgba(8,36,28,0.8)") : "rgba(255,255,255,0.03)",
                    border: "1px solid " + (onB ? "#ef4444" : isCompat ? compatColor : isLocked ? "rgba(148,163,184,0.12)" : "rgba(255,255,255,0.08)"),
                    borderRadius: 8, padding: "6px 2px", display: "flex", flexDirection: "column", alignItems: "center", gap: 2,
                    cursor: isLocked ? "not-allowed" : (onB || bench.length < 2 ? "pointer" : "default"),
                    boxShadow: onB ? "0 0 10px rgba(239,68,68,0.4)" : isCompat ? ("0 0 10px " + compatColor + "55") : "none",
                    opacity: (!onB && bench.length >= 2) ? 0.45 : isLocked ? 0.28 : 1,
                    filter: isLocked ? "grayscale(0.8)" : "none",
                    transition: "opacity 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease"
                  }}
                >
                  {onB && (
                    <span style={{ position: "absolute", top: 2, right: 2, width: 14, height: 14, borderRadius: "50%", background: "#ef4444", color: "#fff", fontSize: 11, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 0 4px #ef4444" }}>✕</span>
                  )}
                  {isCompat && (
                    <span style={{ position: "absolute", top: 2, right: 2, fontSize: 11, lineHeight: 1 }}>{compatInfo.needsHeat ? "🔥" : "✨"}</span>
                  )}
                  <span style={{ fontSize: 16 }}>{item.icon}</span>
                  <span style={{ fontSize: 11, fontWeight: 800, color: onB ? "#fca5a5" : isLocked ? "#64748b" : item.color }}>{item.name}</span>
                  {onB && <span style={{ fontSize: 11, fontWeight: 900, color: "#f87171" }}>✕ REMOVE</span>}
                  {isCompat && <span style={{ fontSize: 11, fontWeight: 900, color: compatColor }}>{compatInfo.needsHeat ? "NEEDS HEAT" : "REACTS"}</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   REAL-LIFE 3D CHEMISTRY LAB (THREE.JS + MULTI-REACTANT + DAILY SCIENCE)
   ═══════════════════════════════════════════════════════════════════════ */

const REAL_LIFE_ITEMS = [
  { id:"lemon", name:"Lemon", formula:"C₆H₈O₇", label:"Lemon Juice", color:"#fde047", icon:"🍋", tag:"Kitchen" },
  { id:"vinegar", name:"Vinegar", formula:"CH₃COOH", label:"White Vinegar", color:"#fef08a", icon:"🍶", tag:"Kitchen" },
  { id:"baking_soda", name:"Baking Soda", formula:"NaHCO₃", label:"Baking Soda", color:"#e2e8f0", icon:"🧂", tag:"Kitchen" },
  { id:"milk", name:"Milk", formula:"Casein+H₂O", label:"Fresh Milk", color:"#f8fafc", icon:"🥛", tag:"Kitchen" },
  { id:"haldi", name:"Haldi", formula:"Curcumin", label:"Turmeric Powder", color:"#f59e0b", icon:"🟡", tag:"Indicator" },
  { id:"cabbage", name:"Red Cabbage", formula:"Anthocyanin", label:"Cabbage Extract", color:"#9333ea", icon:"🥬", tag:"Indicator" },
  { id:"tea", name:"Black Tea", formula:"Tannins", label:"Brewed Tea", color:"#78350f", icon:"🍵", tag:"Kitchen" },
  { id:"sugar", name:"Sugar", formula:"C₁₂H₂₂O₁₁", label:"Sugar Syrup", color:"#e2e8f0", icon:"🧊", tag:"Kitchen" },
  { id:"yeast", name:"Yeast", formula:"Bio-Enzyme", label:"Active Yeast", color:"#d6d3d1", icon:"🍞", tag:"Kitchen" },
  { id:"oil", name:"Cooking Oil", formula:"Triglyceride", label:"Vegetable Oil", color:"#fbbf24", icon:"🫒", tag:"Kitchen" },
  { id:"nacl", name:"Salt", formula:"NaCl", label:"Table Salt", color:"#f1f5f9", icon:"🧂", tag:"Kitchen" },

  { id:"bleach", name:"Bleach", formula:"NaClO", label:"Household Bleach", color:"#bae6fd", icon:"🧴", tag:"Home" },
  { id:"hcl", name:"Acid (HCl)", formula:"HCl", label:"Toilet / Lab Acid", color:"#f87171", icon:"🧪", tag:"Lab" },
  { id:"nh3", name:"Glass Clean", formula:"NH₃", label:"Ammonia Cleaner", color:"#67e8f9", icon:"🪟", tag:"Home" },
  { id:"dish_soap", name:"Dish Soap", formula:"Surfactant", label:"Liquid Dish Soap", color:"#ec4899", icon:"🧼", tag:"Home" },
  { id:"antacid", name:"Antacid", formula:"Mg(OH)₂", label:"Antacid / ENO", color:"#e0f2fe", icon:"💊", tag:"Home" },
  { id:"alum", name:"Fitkari", formula:"KAl(SO₄)₂", label:"Alum Crystal", color:"#cbd5e1", icon:"💎", tag:"Home" },
  { id:"muddy_water", name:"Dirty Water", formula:"H₂O + Clay", label:"Muddy Water", color:"#92400e", icon:"🌊", tag:"Home" },
  { id:"h2o", name:"Water", formula:"H₂O", label:"Pure Water", color:"#38bdf8", icon:"💧", tag:"Home" },

  { id:"h2o2", name:"Peroxide", formula:"H₂O₂", label:"Hydrogen Peroxide", color:"#22d3ee", icon:"🫧", tag:"Lab" },
  { id:"ki", name:"KI Catalyst", formula:"KI", label:"Potassium Iodide", color:"#facc15", icon:"⚗️", tag:"Lab" },
  { id:"naoh", name:"Lye (NaOH)", formula:"NaOH", label:"Caustic Soda", color:"#60a5fa", icon:"🔵", tag:"Lab" },
  { id:"nh4cl", name:"NH₄Cl", formula:"NH₄Cl", label:"Ammonium Chloride", color:"#67e8f9", icon:"❄️", tag:"Lab" },
  { id:"i2", name:"Iodine", formula:"I₂", label:"Iodine Tincture", color:"#a855f7", icon:"🟣", tag:"Indicator" },
  { id:"phenol", name:"Phenolphth.", formula:"C₂₀H₁₄O₄", label:"Phenolphthalein", color:"#f472b6", icon:"🩷", tag:"Indicator" },
  { id:"cuso4", name:"CuSO₄", formula:"CuSO₄", label:"Copper Sulfate", color:"#2563eb", icon:"💠", tag:"Lab" },
  { id:"caco3", name:"Marble", formula:"CaCO₃", label:"Marble / Chalk", color:"#e2e8f0", icon:"🪨", tag:"Lab" },
  { id:"h2so4", name:"Acid Rain", formula:"H₂SO₄", label:"Sulfuric Acid", color:"#ef4444", icon:"⚠️", tag:"Lab" },

  { id:"al", name:"Aluminium", formula:"Al", label:"Aluminium Foil", color:"#94a3b8", icon:"🛡️", tag:"Metal" },
  { id:"cu", name:"Copper", formula:"Cu", label:"Copper Wire", color:"#ea580c", icon:"🔌", tag:"Metal" },
  { id:"zn", name:"Zinc", formula:"Zn", label:"Zinc Strip", color:"#64748b", icon:"⚙️", tag:"Metal" },
  { id:"fe", name:"Rusty Iron", formula:"Fe₂O₃/Fe", label:"Rusty Nail", color:"#b45309", icon:"🔩", tag:"Metal" }
];

const REAL_LIFE_MODES = [
  { id:"all", label:"All", icon:"🔬", desc:"All 27 real-life experiments" },
  { id:"kitchen", label:"Ghar Ka Lab", icon:"🏠", desc:"Kitchen, Food Purity & Natural Indicators" },
  { id:"safety", label:"Home Safety", icon:"⚠️", desc:"Never-Mix Hazards & Everyday Fixes" },
  { id:"craft", label:"Craft & Electro", icon:"⚡", desc:"Soap, Battery, Fitkari & 3D Electrolysis" }
];

const REAL_LIFE_RXNS = [
  {
    id:"haldi_base", r:["haldi","naoh"], mode:"kitchen",
    name:"Turmeric Natural pH Test", nameHi:"हल्दी बेस टेस्ट (साबुन से लाल रंग)",
    eq:"Curcumin (Yellow) + OH⁻ → Anionic Curcumin (Crimson Red)",
    category:"Natural Indicator", anim:"color_shift", color:"#dc2626", pH:12.5, tempDelta:2,
    explain:"Curcumin in turmeric shifts its conjugated molecular structure in alkaline solutions, turning bright crimson red!",
    explainHi:"हल्दी में मौजूद Curcumin क्षार (Soap/Base) के संपर्क में आते ही अपनी संरचना बदलकर गहरा लाल हो जाता है।",
    realLife:"That's why washing a turmeric curry stain with alkaline soap turns the yellow spot bright red!",
    realLifeHi:"इसी वजह से कपड़ों पर लगे हल्दी के दाग पर साबुन रगड़ने से वह लाल हो जाता है!",
    safety:"safe", safetyNote:"Safe natural indicator demo.", safetyNoteHi:"बिल्कुल सुरक्षित घरेलू प्रयोग।"
  },
  {
    id:"haldi_reversal", r:["haldi","naoh","lemon"], mode:"kitchen",
    name:"3-Part Haldi Stain Reversal!", nameHi:"हल्दी का लाल दाग वापस पीला!",
    eq:"Red Curcumin⁻ + H⁺ (Citric Acid) → Yellow Curcumin",
    category:"3-Part Acid-Base", anim:"color_shift", color:"#facc15", pH:4.2, tempDelta:1,
    explain:"Adding lemon juice neutralizes the base and protonates curcumin back into its original golden-yellow form!",
    explainHi:"नींबू का एसिड बेस को न्यूट्रलाइज़ कर देता है और लाल हुआ हल्दी वापस अपने पीले रंग में लौट आता है!",
    realLife:"Real laundry hack: rub lemon juice or vinegar on a soap-reddened haldi stain before rinsing!",
    realLifeHi:"असली घरेलू टिप: साबुन से लाल हुए हल्दी के दाग पर नींबू रगड़ने से रंग तुरंत वापस हल्का हो जाता है।",
    safety:"safe", safetyNote:"3-part reversible pH chemistry.", safetyNoteHi:"3 चीजों का सुरक्षित रिवर्सिबल टेस्ट।"
  },
  {
    id:"haldi_adulteration", r:["haldi","hcl"], mode:"kitchen",
    name:"Turmeric Metanil Yellow Purity Check", nameHi:"हल्दी में मिलावट जांच टेस्ट",
    eq:"Pure Haldi + HCl → Yellow | Metanil Yellow + HCl → Magenta",
    category:"Food Adulteration", anim:"color_shift", color:"#eab308", pH:1.5, tempDelta:0,
    explain:"Pure turmeric stays yellow with a few drops of HCl. If adulterated with toxic Metanil Yellow dye, it flashes violet-magenta!",
    explainHi:"असली हल्दी में HCl डालने पर रंग पीला ही रहता है; अगर नकली Metanil Yellow की मिलावट हो तो तुरंत बैंगनी-गुलाबी हो जाता है!",
    realLife:"FSSAI-recommended household food safety screening test for loose turmeric powder.",
    realLifeHi:"FSSAI द्वारा सुझाया गया हल्दी की शुद्धता जांचने का असली तरीका।",
    safety:"caution", safetyNote:"Handle HCl carefully with dropper.", safetyNoteHi:"एसिड केवल ड्रॉपर से सावधानी से डालें।"
  },
  {
    id:"cabbage_acid", r:["cabbage","lemon"], mode:"kitchen",
    name:"Red Cabbage Acid Rainbow", nameHi:"लाल पत्तागोभी एसिड टेस्ट",
    eq:"Anthocyanin (Purple) + H⁺ → Flavylium Cation (Ruby Pink)",
    category:"Natural Indicator", anim:"color_shift", color:"#f43f5e", pH:2.6, tempDelta:0,
    explain:"Red cabbage contains anthocyanin pigment which turns vivid ruby pink/red when mixed with acidic lemon juice.",
    explainHi:"लाल पत्तागोभी का Anthocyanin रंग नींबू जैसे एसिड में तुरंत चमकीला गुलाबी-लाल हो जाता है।",
    realLife:"You can boil red cabbage at home to make a free full-spectrum pH paper for testing drinks and soil!",
    realLifeHi:"घर पर लाल पत्तागोभी उबालकर आप खुद का फ्री pH इंडिकेटर बना सकते हैं!",
    safety:"safe", safetyNote:"100% food-safe science.", safetyNoteHi:"100% सुरक्षित किचन एक्सपेरिमेंट।"
  },
  {
    id:"cabbage_base", r:["cabbage","baking_soda"], mode:"kitchen",
    name:"Red Cabbage Alkaline Emerald", nameHi:"पत्तागोभी बेकिंग सोडा से हरी!",
    eq:"Anthocyanin (Purple) + HCO₃⁻ → Quinonoidal Base (Teal-Green)",
    category:"Natural Indicator", anim:"color_shift", color:"#10b981", pH:8.8, tempDelta:0,
    explain:"In mild bases like baking soda, anthocyanin shifts from purple to stunning emerald teal-green!",
    explainHi:"बेकिंग सोडा जैसे हल्के बेस में पत्तागोभी का रस बैंगनी से बदलकर चमकीला हरा-नीला हो जाता है!",
    realLife:"Chefs use baking soda & red cabbage pH shifts to naturally color frostings and mocktails.",
    realLifeHi:"शेफ और फूड साइंटिस्ट इसी pH बदलाव से नेचुरल फूड कलर बनाते हैं।",
    safety:"safe", safetyNote:"Safe kitchen chemistry.", safetyNoteHi:"पूरी तरह सुरक्षित।"
  },
  {
    id:"milk_starch", r:["milk","i2"], mode:"kitchen",
    name:"Milk Starch Adulteration Test", nameHi:"दूध में स्टार्च मिलावट जांच",
    eq:"Amylose (Starch) + I₂ → Deep Blue-Black Triiodide Complex",
    category:"Food Adulteration", anim:"color_shift", color:"#1e1b4b", pH:6.7, tempDelta:0,
    explain:"Pure milk turns brownish with iodine. If starch/maida was added to thicken fake milk, it snaps to deep blue-black!",
    explainHi:"असली दूध आयोडीन से हल्का भूरा रहता है, लेकिन अगर दूध या खोये में स्टार्च/मैदा मिलाया गया है तो वह गहरा नीला-काला हो जाता है!",
    realLife:"Used across India to test adulterated milk, khoya, and paneer in under 5 seconds.",
    realLifeHi:"भारत में दूध, पनीर और खोये में स्टार्च की मिलावट पकड़ने का सबसे तेज़ असली टेस्ट!",
    safety:"caution", safetyNote:"Do not drink milk after adding iodine.", safetyNoteHi:"आयोडीन मिला दूध पिएं नहीं।"
  },
  {
    id:"milk_paneer", r:["milk","lemon"], needsHeat:true, mode:"kitchen",
    name:"Homemade Paneer (Casein Curdling)", nameHi:"दूध से पनीर बनना (Casein Curdling)",
    eq:"Casein Micelles + Citric Acid + Heat → Solid Curds + Whey",
    category:"Food Science", anim:"curdle", color:"#fef9c3", pH:4.6, tempDelta:60,
    explain:"Heat unfolds milk proteins and citric acid drops the pH to 4.6 (isoelectric point), causing casein curds to separate from clear whey!",
    explainHi:"गर्म करने और नींबू के एसिड से दूध का pH 4.6 पर आ जाता है, जिससे Casein प्रोटीन आपस में जुड़कर पनीर बन जाता है और पानी अलग हो जाता है।",
    realLife:"Exact dairy science behind making fresh paneer, ricotta cheese, and chhena for rasgulla!",
    realLifeHi:"रसगुल्ले का छेना और घर का ताज़ा पनीर इसी केमिस्ट्री से बनता है!",
    safety:"safe", safetyNote:"Hot vessel during heating.", safetyNoteHi:"गर्म बीकर का ध्यान रखें।"
  },
  {
    id:"tea_lemon", r:["tea","lemon"], mode:"kitchen",
    name:"Lemon Tea Golden Lightening", nameHi:"नींबू चाय का रंग हल्का होना",
    eq:"Thearubigins (Dark) + H⁺ → Protonated Light Amber Form",
    category:"Kitchen Equilibrium", anim:"color_shift", color:"#f59e0b", pH:3.5, tempDelta:0,
    explain:"Black tea pigments (thearubigins) act like weak acid indicators—citric acid shifts them from dark brown to bright amber!",
    explainHi:"काली चाय के Tannins/Thearubigins खुद एक pH इंडिकेटर हैं; नींबू डालते ही वे गहरे भूरे से सुनहरे रंग में बदल जाते हैं।",
    realLife:"Every cup of Nimbu Chai demonstrates reversible Le Chatelier's acid-base equilibrium!",
    realLifeHi:"हर नींबू चाय के कप में यही केमिकल इक्विलिब्रियम लाइव दिखता है!",
    safety:"safe", safetyNote:"Food-safe reaction.", safetyNoteHi:"सुरक्षित घरेलू प्रयोग।"
  },
  {
    id:"nimbu_soda", r:["baking_soda","lemon"], mode:"kitchen",
    name:"Instant Fizzy Nimbu Soda", nameHi:"इंस्टेंट नींबू सोडा (CO₂ झाग)",
    eq:"3NaHCO₃ + C₆H₈O₇ → Na₃C₆H₅O₇ + 3H₂O + 3CO₂↑",
    category:"Gas Evolution", anim:"fizz", color:"#fef08a", pH:6.1, tempDelta:-4,
    explain:"Citric acid reacts rapidly with sodium bicarbonate releasing refreshing CO₂ gas bubbles while slightly cooling the drink!",
    explainHi:"नींबू का सिट्रिक एसिड बेकिंग सोडा से मिलकर तुरंत CO₂ गैस के बुलबुले बनाता है और घोल को हल्का ठंडा भी करता है।",
    realLife:"Exact reaction behind fizzy bath bombs, ENO/antacid fizz, and homemade soda!",
    realLifeHi:"बाथ बॉम्ब और झटपट सोडा ड्रिंक इसी रिएक्शन से बनते हैं!",
    safety:"safe", safetyNote:"Safe effervescent reaction.", safetyNoteHi:"पूरी तरह सुरक्षित।"
  },
  {
    id:"kitchen_volcano", r:["vinegar","baking_soda","dish_soap"], mode:"kitchen",
    name:"3-Part Kitchen Foam Volcano!", nameHi:"3-चीजों वाला किचन फोम ज्वालामुखी!",
    eq:"CH₃COOH + NaHCO₃ + Soap → Trapped CO₂ Foam Eruption",
    category:"3-Part Eruption", anim:"foam_erupt", color:"#f472b6", pH:6.0, tempDelta:-3,
    explain:"Vinegar + Baking Soda creates CO₂ gas while Dish Soap lowers surface tension to trap every bubble into rising lava foam!",
    explainHi:"सिरका और बेकिंग सोडा CO₂ गैस बनाते हैं और डिश सोप उस गैस को फंसाकर झाग का ज्वालामुखी खड़ा कर देता है!",
    realLife:"Favorite science-fair volcano and eco-friendly drain foaming cleaner!",
    realLifeHi:"स्कूल साइंस प्रोजेक्ट और सिंक साफ करने का शानदार नेचुरल तरीका!",
    safety:"safe", safetyNote:"Messy foam! Use a tray.", safetyNoteHi:"झाग बाहर आ सकता है, सुरक्षित प्रयोग।"
  },
  {
    id:"yeast_ferment", r:["yeast","sugar","h2o"], needsHeat:true, mode:"kitchen",
    name:"3-Part Bread & Bio Fermentation", nameHi:"खमीर (Yeast) से ब्रेड/भटूरा फूलना",
    eq:"C₆H₁₂O₆ -[Yeast, 38°C]-> 2C₂H₅OH + 2CO₂↑",
    category:"3-Part Biochemistry", anim:"fizz", color:"#fde68a", pH:5.5, tempDelta:15,
    explain:"Warm water wakes up yeast enzymes which digest sugar into ethanol and CO₂ bubbles—making dough rise soft and fluffy!",
    explainHi:"गुनगुने पानी में खमीर (Yeast) चीनी को पचाकर CO₂ गैस बनाता है, जिससे ब्रेड, पिज़्ज़ा बेस और भटूरे का आटा फूल जाता है!",
    realLife:"Used in bakeries, idli/dosa/naan fermentation, and industrial biofuel production.",
    realLifeHi:"बेकरी ब्रेड, नान और बायो-एथेनॉल फ्यूल बनाने की असली प्रक्रिया!",
    safety:"safe", safetyNote:"Keep warm (not boiling) for live yeast.", safetyNoteHi:"हल्की आंच पर बढ़िया काम करता है।"
  },
  {
    id:"bleach_hcl_danger", r:["bleach","hcl"], mode:"safety",
    name:"DANGER: Bleach + Acid = Chlorine Gas!", nameHi:"खतरा! ब्लीच + एसिड = जहरीली क्लोरीन गैस!",
    eq:"NaClO + 2HCl → NaCl + H₂O + Cl₂↑ (TOXIC GAS)",
    category:"Household Hazard", anim:"gas_toxic", color:"#bef264", pH:2.0, tempDelta:14,
    explain:"NEVER mix bleach with toilet acid cleaner! It instantly liberates choking green-yellow chlorine gas that burns eyes and lungs.",
    explainHi:"कभी भी ब्लीच (आला/हाइपो) और टॉयलेट एसिड को न मिलाएं! तुरंत जहरीली पीली-हरी क्लोरीन गैस निकलती है जो फेफड़ों को नुकसान पहुंचाती है।",
    realLife:"Leading cause of accidental household chemical poisoning worldwide. Always rinse thoroughly between cleaners!",
    realLifeHi:"घर में सफाई के दौरान होने वाली सबसे खतरनाक गलती! दोनों को कभी एक साथ इस्तेमाल न करें।",
    safety:"danger", safetyNote:"EXTREME HAZARD: Never mix in real life!", safetyNoteHi:"असली जीवन में कभी न मिलाएं — जानलेवा धुआं!"
  },
  {
    id:"bleach_nh3_danger", r:["bleach","nh3"], mode:"safety",
    name:"DANGER: Bleach + Ammonia = Chloramine!", nameHi:"खतरा! ब्लीच + ग्लास क्लीनर = क्लोरामीन गैस!",
    eq:"NaClO + NH₃ → NaOH + NH₂Cl↑ (Toxic Chloramine)",
    category:"Household Hazard", anim:"gas_toxic", color:"#a3e635", pH:11.0, tempDelta:10,
    explain:"Mixing bleach with ammonia glass cleaner forms toxic chloramine vapors causing chest pain, coughing, and severe airway irritation.",
    explainHi:"ब्लीच और अमोनिया (ग्लास क्लीनर) मिलाने से Chloramine नामक जहरीली गैस बनती है जिससे सांस लेने में गंभीर तकलीफ होती है।",
    realLife:"Always check cleaner labels—never combine chlorine bleach with glass or bathroom ammonia sprays.",
    realLifeHi:"सफाई करते समय अलग-अलग केमिकल स्प्रे कभी आपस में न मिलाएं।",
    safety:"danger", safetyNote:"TOXIC FUMES: Evacuate & ventilate if mixed!", safetyNoteHi:"बेहद जहरीला धुआं — तुरंत खुली हवा में जाएं!"
  },
  {
    id:"bleach_vinegar_danger", r:["bleach","vinegar"], mode:"safety",
    name:"DANGER: Bleach + Vinegar = Chlorine Vapor!", nameHi:"खतरा! ब्लीच + सिरका = क्लोरीन धुआं!",
    eq:"NaClO + CH₃COOH → HClO → Cl₂↑ + H₂O",
    category:"Household Hazard", anim:"gas_toxic", color:"#d9f99d", pH:4.0, tempDelta:8,
    explain:"Even mild kitchen vinegar lowers bleach pH enough to convert hypochlorite into toxic chlorine gas!",
    explainHi:"सिरका हल्का एसिड होने के बावजूद ब्लीच के साथ मिलकर खतरनाक क्लोरीन गैस छोड़ता है।",
    realLife:"Never add vinegar to bleach laundry loads thinking it boosts whitening—it releases toxic gas.",
    realLifeHi:"कपड़े धोते समय ब्लीच में कभी सिरका न डालें!",
    safety:"danger", safetyNote:"TOXIC GAS WARNING: Do not mix!", safetyNoteHi:"खतरनाक धुआं — न मिलाएं!"
  },
  {
    id:"drain_cleaner_3", r:["al","naoh","h2o"], mode:"safety",
    name:"3-Part Drain Opener Exotherm", nameHi:"ड्रेन क्लीनर (नाली खोलने वाला रिएक्शन)",
    eq:"2Al + 2NaOH + 6H₂O → 2Na[Al(OH)₄] + 3H₂↑ + Heat",
    category:"3-Part Household", anim:"fizz", color:"#7dd3fc", pH:13.5, tempDelta:48,
    explain:"Commercial drain cleaners mix caustic soda pellets and aluminium flakes; water triggers intense heat + H₂ gas to melt grease clogs!",
    explainHi:"बाजार के ड्रेन क्लीनर में कास्टिक सोडा और एल्युमिनियम होता है; पानी पड़ते ही तेज गर्मी और हाइड्रोजन गैस बनती है जो जमी चिकनाई को पिघला देती है।",
    realLife:"Explains why drain opener powder gets boiling hot in sinks—keep faces away & never use a plunger right after!",
    realLifeHi:"इसलिए नाली क्लीनर डालने पर पाइप बहुत गर्म हो जाता है — चेहरे को दूर रखें!",
    safety:"caution", safetyNote:"Flammable H₂ gas & caustic heat.", safetyNoteHi:"गर्म और ज्वलनशील H₂ गैस से सावधान।"
  },
  {
    id:"stomach_antacid", r:["hcl","antacid"], mode:"safety",
    name:"Stomach Acidity Relief", nameHi:"पेट की एसिडिटी और एंटासिड (Relief)",
    eq:"2HCl + Mg(OH)₂ → MgCl₂ + 2H₂O",
    category:"Health & Body", anim:"clean_clear", color:"#bae6fd", pH:6.8, tempDelta:5,
    explain:"Excess stomach HCl (pH 1.5) is gently neutralized by weak base Magnesium Hydroxide (Milk of Magnesia), bringing pH safely near 7!",
    explainHi:"पेट में बढ़े हुए HCl एसिड को एंटासिड (Mg(OH)₂) धीरे से न्यूट्रलाइज़ करके pH को सुरक्षित स्तर (6.8) पर ले आता है।",
    realLife:"How Digene, Gelusil, and Milk of Magnesia stop heartburn within minutes without burning the stomach.",
    realLifeHi:"Digene/Gelusil जैसी दवाएं बिल्कुल इसी केमिस्ट्री से जलन शांत करती हैं!",
    safety:"safe", safetyNote:"Medical neutralization.", safetyNoteHi:"सुरक्षित मेडिकल रिएक्शन।"
  },
  {
    id:"rust_removal", r:["fe","vinegar"], mode:"safety",
    name:"Natural Household Rust Removal", nameHi:"सिरके से लोहे का जंग साफ करना",
    eq:"Fe₂O₃ + 6CH₃COOH → 2Fe(CH₃COO)₃ + 3H₂O",
    category:"Everyday Fix", anim:"fizz", color:"#d97706", pH:4.2, tempDelta:2,
    explain:"Acetic acid chelates and dissolves stubborn iron(III) oxide rust off tools and bolts without harsh mineral acids!",
    explainHi:"सिरका लोहे पर जमे भूरे जंग (Fe₂O₃) को धीरे-धीरे घोलकर औजारों को दोबारा चमका देता है।",
    realLife:"Soaking rusty nuts, bolts, or bike chains in white vinegar overnight restores bare metal!",
    realLifeHi:"जंग लगे नट-बोल्ट या ताले को रात भर सिरके में डुबोने से जंग छूट जाता है!",
    safety:"safe", safetyNote:"Safe DIY rust cleaner.", safetyNoteHi:"सुरक्षित घरेलू तरीका।"
  },
  {
    id:"soap_making", r:["oil","naoh","h2o"], needsHeat:true, mode:"craft",
    name:"3-Part Saponification (Real Soap!)", nameHi:"तेल + कास्टिक सोडा से असली साबुन बनाना!",
    eq:"Triglyceride (Oil) + 3NaOH -[Heat]-> 3 R-COONa (Soap) + Glycerol",
    category:"3-Part Manufacturing", anim:"curdle", color:"#f8fafc", pH:9.5, tempDelta:55,
    explain:"Heating vegetable oil with NaOH breaks ester bonds (saponification), creating creamy solid soap molecules + moisturizing glycerol!",
    explainHi:"तेल और कास्टिक सोडा को गर्म करने पर Saponification रिएक्शन होता है, जिससे असली साबुन और ग्लिसरॉल बनता है!",
    realLife:"Exact 4,000-year-old chemical process behind every handmade bar of bathing and laundry soap!",
    realLifeHi:"दुनिया का हर असली नहाने और कपड़े धोने का साबुन इसी एक रिएक्शन से बनता है!",
    safety:"caution", safetyNote:"Cure handmade soap before skin contact.", safetyNoteHi:"कास्टिक सोडा त्वचा के लिए तीक्ष्ण है, साबुन को ठंडा/क्योर होने दें।"
  },
  {
    id:"fitkari_water", r:["muddy_water","alum"], mode:"craft",
    name:"Fitkari (Alum) Water Purification", nameHi:"फिटकरी से गंदा पानी साफ करना",
    eq:"Al³⁺ + 3H₂O → Al(OH)₃↓ + 3H⁺ (Coagulates Clay Particles)",
    category:"Water Treatment", anim:"clean_clear", color:"#7dd3fc", pH:6.4, tempDelta:0,
    explain:"Alum releases positively charged Al³⁺ ions that neutralize negatively charged mud particles, clumping them to settle at the bottom!",
    explainHi:"फिटकरी के Al³⁺ आयन मिट्टी के कणों को आपस में चिपकाकर भारी कर देते हैं, जिससे गंदगी नीचे बैठ जाती है और ऊपर का पानी साफ हो जाता है!",
    realLife:"Used in Indian homes during monsoon and in municipal water plants worldwide to clarify turbid water.",
    realLifeHi:"बारिश के दिनों में घरों और वाटर ट्रीटमेंट प्लांट में पानी साफ करने की सबसे भरोसेमंद तकनीक!",
    safety:"safe", safetyNote:"Boil/filter clarified water before drinking.", safetyNoteHi:"अवसाद नीचे बैठने के बाद पानी छानकर उबालें।"
  },
  {
    id:"cold_pack", r:["nh4cl","h2o"], mode:"craft",
    name:"Instant Sports Ice Pack", nameHi:"बिना फ्रिज के तुरंत ठंडा आइस-पैक!",
    eq:"NH₄Cl(s) + H₂O → NH₄⁺(aq) + Cl⁻(aq)  (ΔH = +14.8 kJ/mol)",
    category:"Endothermic Cooling", anim:"endo_freeze", color:"#67e8f9", pH:5.2, tempDelta:-22,
    explain:"Breaking the NH₄Cl crystal lattice absorbs heat from surrounding water, plunging the beaker temperature toward freezing!",
    explainHi:"NH₄Cl पानी में घुलते समय आसपास की गर्मी सोख लेता है (Endothermic), जिससे बिना फ्रिज के बीकर का तापमान बर्फ जैसा ठंडा हो जाता है!",
    realLife:"How single-use sports injury cold packs turn freezing cold in 5 seconds when squeezed!",
    realLifeHi:"खिलाड़ियों के चोट लगने पर दबाते ही ठंडे होने वाले इंस्टेंट आइस-पैक ऐसे ही काम करते हैं!",
    safety:"safe", safetyNote:"Frosty glass! Safe endothermic demo.", safetyNoteHi:"ठंडा रिएक्शन — पूरी तरह सुरक्षित।"
  },
  {
    id:"elephant_3part", r:["h2o2","dish_soap","ki"], mode:"craft",
    name:"3-Part Elephant Toothpaste Volcano! 🐘", nameHi:"3-चीजों वाला हाथी टूथपेस्ट धमाका! 🐘",
    eq:"2H₂O₂ -[KI + Soap]-> 2H₂O + O₂↑ + Towering Warm Foam",
    category:"3-Part Mega Catalysis", anim:"foam_erupt", color:"#fbbf24", pH:7.0, tempDelta:42,
    explain:"KI rapidly catalyzes H₂O₂ breakdown into hot O₂ gas & steam, while Dish Soap traps the gas into a massive overflowing foam geyser!",
    explainHi:"KI कैटालिस्ट H₂O₂ को तेजी से ऑक्सीजन और भाप में तोड़ता है, और डिश सोप उस गैस को विशाल झाग के फव्वारे में बदल देता है!",
    realLife:"Demonstrates homogeneous catalysis—KI speeds up the reaction 1000x without getting consumed!",
    realLifeHi:"कैटालिस्ट (Catalyst) कैसे बिना खर्च हुए रिएक्शन की स्पीड 1000 गुना बढ़ाता है, इसका बेस्ट उदाहरण!",
    safety:"caution", safetyNote:"Steam & foam get hot!", safetyNoteHi:"झाग गर्म होता है, दूर से देखें।"
  },
  {
    id:"titration_3part", r:["hcl","naoh","phenol"], mode:"craft",
    name:"3-Part Neutralization + Indicator", nameHi:"3-चीजों का इंडिकेटर न्यूट्रलाइजेशन",
    eq:"HCl + NaOH + Phenolphthalein → NaCl + H₂O (Colorless Endpoint)",
    category:"3-Part Analytical", anim:"clean_clear", color:"#e2e8f0", pH:7.0, tempDelta:12,
    explain:"Phenolphthalein glows neon pink in NaOH, then snaps crystal clear the instant HCl completely neutralizes every OH⁻ ion!",
    explainHi:"NaOH में गुलाबी दिखने वाला Phenolphthalein, HCl डालते ही न्यूट्रलाइज होकर बिल्कुल पानी जैसा साफ हो जाता है!",
    realLife:"Used daily in pharmaceutical labs and water quality testing to measure exact acid/base strength.",
    realLifeHi:"दवाई कंपनियों और पानी की लैब में शुद्धता नापने का सबसे प्रमुख टेस्ट!",
    safety:"caution", safetyNote:"Corrosive acid & base.", safetyNoteHi:"एसिड और बेस से सावधान।"
  },
  {
    id:"electrolysis_brine", r:["h2o","nacl"], needsElectrodes:true, mode:"craft",
    name:"3D Electrolysis of Saltwater", nameHi:"बिजली से नमक-पानी का इलेक्ट्रोलिसिस",
    eq:"2NaCl + 2H₂O -[DC Power]-> 2NaOH + H₂↑(Cathode) + Cl₂↑(Anode)",
    category:"Electrochemistry", anim:"electrolysis", color:"#38bdf8", pH:12.0, tempDelta:6,
    explain:"DC electricity splits saltwater: Hydrogen gas bubbles vigorously at the negative cathode while Chlorine forms at the anode!",
    explainHi:"DC करंट लगाने पर नमक-पानी टूट जाता है: नेगेटिव रॉड पर हाइड्रोजन गैस के बुलबुले और पॉजिटिव पर क्लोरीन बनती है!",
    realLife:"Chlor-Alkali industrial process making caustic soda, PVC plastics, and green hydrogen fuel!",
    realLifeHi:"ग्रीन हाइड्रोजन फ्यूल और क्लोरीन बनाने की असली इंडस्ट्रियल विधि!",
    safety:"caution", safetyNote:"Ventilate gas produced at anode.", safetyNoteHi:"एनोड से निकलने वाली गैस से सावधान।"
  },
  {
    id:"lemon_battery", r:["cu","zn","lemon"], needsElectrodes:true, mode:"craft",
    name:"3-Part Lemon Battery (Lights LED!)", nameHi:"नींबू से बैटरी बनाना (LED जलेगी!)",
    eq:"Zn → Zn²⁺ + 2e⁻  |  2H⁺ + 2e⁻ → H₂↑  (~0.9V per cell)",
    category:"3-Part Galvanic Cell", anim:"battery_led", color:"#facc15", pH:2.5, tempDelta:1,
    explain:"Zinc oxidizes more easily than Copper, pushing electrons through the external wire and lighting up the 3D LED bulb!",
    explainHi:"जिंक (Zn) कॉपर की तुलना में आसानी से इलेक्ट्रॉन छोड़ता है; नींबू के एसिड के जरिए करंट बहता है और हमारी 3D LED जल उठती है!",
    realLife:"Same redox principle invented by Alessandro Volta in 1800—and used inside every modern battery!",
    realLifeHi:"दुनिया की पहली बैटरी (Voltaic Pile) और आज की सभी बैटरियों का मूल सिद्धांत!",
    safety:"safe", safetyNote:"Low voltage (~1V) safe experiment!", safetyNoteHi:"पूरी तरह सुरक्षित लो-वोल्टेज बैटरी!"
  },
  {
    id:"copper_plating", r:["cuso4","cu","fe"], needsElectrodes:true, mode:"craft",
    name:"3-Part Copper Electroplating!", nameHi:"लोहे पर तांबे की परत चढ़ाना (Electroplating)",
    eq:"Anode: Cu → Cu²⁺ + 2e⁻  |  Cathode (Fe): Cu²⁺ + 2e⁻ → Cu(s)",
    category:"3-Part Electrochemistry", anim:"plating", color:"#2563eb", pH:4.5, tempDelta:4,
    explain:"Electric current pulls Cu²⁺ ions from the blue solution onto the iron nail, coating it in gleaming metallic copper!",
    explainHi:"बिजली के करंट से नीले CuSO₄ घोल के कॉपर आयन लोहे की कील पर जम जाते हैं और उस पर तांबे की चमकदार परत चढ़ जाती है!",
    realLife:"Exact process used to gold-plate jewelry, chrome-plate car bumpers, and coat circuit boards!",
    realLifeHi:"गहनों पर सोने की पॉलिश, कार के बंपर पर क्रोम और PCB बनाने की असली तकनीक!",
    safety:"caution", safetyNote:"Copper sulfate is toxic if swallowed.", safetyNoteHi:"CuSO₄ जहरीला है, हाथ धोएं।"
  },
  {
    id:"acid_rain_marble", r:["caco3","h2so4"], mode:"safety",
    name:"Acid Rain Erodes Marble (Taj Mahal)", nameHi:"एसिड रेन से ताजमहल का मार्बल खराब होना",
    eq:"CaCO₃(Marble) + H₂SO₄ → CaSO₄(Gypsum) + H₂O + CO₂↑",
    category:"Environment", anim:"fizz", color:"#e2e8f0", pH:3.0, tempDelta:5,
    explain:"Sulfuric acid from polluted rain converts hard shiny calcium carbonate marble into crumbly gypsum crust while fizzing CO₂!",
    explainHi:"प्रदूषण से होने वाली Acid Rain का H₂SO₄, संगमरमर (CaCO₃) से रिएक्ट करके उसे भुरभुरे जिप्सम में बदल देता है और सतह पीली/खुरदुरी हो जाती है।",
    realLife:"Real environmental threat known as 'Marble Cancer' affecting historic monuments like the Taj Mahal!",
    realLifeHi:"आगरा के ताजमहल को पीला पड़ने से बचाने के लिए इसी 'मार्बल कैंसर' को रोका जा रहा है!",
    safety:"caution", safetyNote:"Corrosive acid demo.", safetyNoteHi:"एसिड से सावधान।"
  }
];

function findRealLifeReaction(benchList, isHeated, electrodesOn) {
  var ids = benchList.map(function(b) { return b.id; });
  if (ids.length < 2) return { match: null, hint: null };
  var sortedIds = ids.slice().sort().join("+");

  // Prefer longest exact match (3 reactants before 2 reactants)
  var sortedRxns = REAL_LIFE_RXNS.slice().sort(function(a, b) {
    return b.r.length - a.r.length;
  });

  var exact = sortedRxns.find(function(rxn) {
    return rxn.r.slice().sort().join("+") === sortedIds;
  });

  if (exact) {
    if (exact.needsHeat && !isHeated) {
      return { match: null, hint: { type: "heat", rxn: exact } };
    }
    if (exact.needsElectrodes && !electrodesOn) {
      return { match: null, hint: { type: "electrodes", rxn: exact } };
    }
    return { match: exact, hint: null };
  }

  // Check if current bench is a strict subset of a 3-reactant recipe!
  var partial = sortedRxns.find(function(rxn) {
    if (rxn.r.length <= ids.length) return false;
    return ids.every(function(id) { return rxn.r.indexOf(id) !== -1; });
  });
  if (partial) {
    var missing = partial.r.filter(function(id) { return ids.indexOf(id) === -1; });
    return { match: null, hint: { type: "add_more", rxn: partial, missing: missing } };
  }

  return { match: null, hint: null };
}

/* How each 3D Lab item really looks: c colour, d colour strength, t cloudiness.
   kind: liquid (default), powder (a heap until a liquid is added) or solid (stays a solid piece). */
const REAL_LIFE_LOOKS = {
  lemon:{ c:"#e9e08a", d:0.35, t:0.45 }, vinegar:{ c:"#f3e6b0", d:0.14, t:0 },
  baking_soda:{ c:"#f4f5f6", d:0.1, t:0.25, kind:"powder" }, milk:{ c:"#f7f4ea", d:1, t:1 },
  haldi:{ c:"#e39a05", d:1, t:0.55 }, cabbage:{ c:"#6b1f9e", d:0.95, t:0.05 },
  tea:{ c:"#6a2c08", d:0.95, t:0.04 }, sugar:{ c:"#f6efdc", d:0.1, t:0 },
  yeast:{ c:"#c9ab7c", d:0.8, t:0.85 }, oil:{ c:"#e8b21c", d:0.7, t:0 },
  nacl:{ c:"#f8fafc", d:0.06, t:0.03, kind:"powder" }, bleach:{ c:"#edf2c4", d:0.2, t:0 },
  hcl:{ c:"#dfeaf0", d:0.08, t:0 }, nh3:{ c:"#8fd0ea", d:0.4, t:0 },
  dish_soap:{ c:"#f06aa8", d:0.55, t:0.08 }, antacid:{ c:"#f8fafc", d:0.3, t:0.7, kind:"powder" },
  alum:{ c:"#e8eef2", d:0.05, t:0.02, kind:"solid" }, muddy_water:{ c:"#7a5230", d:1, t:0.82 },
  h2o:{ c:"#cfe6ef", d:0.1, t:0 }, h2o2:{ c:"#d6e8f0", d:0.08, t:0 },
  ki:{ c:"#f0ead0", d:0.1, t:0 }, naoh:{ c:"#dce8ee", d:0.08, t:0.02 },
  nh4cl:{ c:"#f8fafc", d:0.06, t:0.04, kind:"powder" }, i2:{ c:"#7a2d06", d:0.95, t:0 },
  phenol:{ c:"#e6edf0", d:0.07, t:0.02 }, cuso4:{ c:"#45aeea", d:0.8, t:0 },
  caco3:{ c:"#eceae4", d:0.05, t:0.04, kind:"solid" }, h2so4:{ c:"#dfe8ec", d:0.08, t:0 },
  al:{ c:"#c9d0d6", kind:"solid" }, cu:{ c:"#c8693a", kind:"solid" },
  zn:{ c:"#a9b3bb", kind:"solid" }, fe:{ c:"#8a4a22", kind:"solid" }
};

/* The same for the finished mixtures */
const REAL_LIFE_RESULT_LOOKS = {
  haldi_base:{ c:"#a8170c", d:1, t:0.45 }, haldi_reversal:{ c:"#eeb20a", d:1, t:0.5 },
  haldi_adulteration:{ c:"#e6a80c", d:1, t:0.45 }, cabbage_acid:{ c:"#dc1f55", d:0.9, t:0.04 },
  cabbage_base:{ c:"#0d8f70", d:0.9, t:0.08 }, milk_starch:{ c:"#15173c", d:1, t:0.92 },
  milk_paneer:{ c:"#d9d98a", d:0.45, t:0.22 }, tea_lemon:{ c:"#d8801a", d:0.75, t:0.03 },
  nimbu_soda:{ c:"#efeab4", d:0.3, t:0.35 }, kitchen_volcano:{ c:"#f0a9ca", d:0.6, t:0.6 },
  yeast_ferment:{ c:"#d3b684", d:0.85, t:0.85 }, bleach_hcl_danger:{ c:"#d8e27e", d:0.45, t:0.05 },
  bleach_nh3_danger:{ c:"#e2ebb2", d:0.3, t:0.12 }, bleach_vinegar_danger:{ c:"#e0e89a", d:0.35, t:0.05 },
  drain_cleaner_3:{ c:"#a7b0b6", d:0.5, t:0.5 }, stomach_antacid:{ c:"#dce9ef", d:0.1, t:0.06 },
  rust_removal:{ c:"#b0601f", d:0.6, t:0.15 }, soap_making:{ c:"#efe6cd", d:0.9, t:0.95 },
  fitkari_water:{ c:"#d3e8ee", d:0.12, t:0.02 }, cold_pack:{ c:"#d6e9f2", d:0.1, t:0.03 },
  elephant_3part:{ c:"#efdf9e", d:0.7, t:0.6 }, titration_3part:{ c:"#e3ebef", d:0.08, t:0 },
  electrolysis_brine:{ c:"#d6e8ef", d:0.1, t:0.04 }, lemon_battery:{ c:"#e9e08a", d:0.35, t:0.42 },
  copper_plating:{ c:"#45aeea", d:0.75, t:0 }, acid_rain_marble:{ c:"#e6e8e6", d:0.25, t:0.4 }
};

/* ═══ THREE.JS INTERACTIVE 3D REAL LAB STAGE ═══ */
function ThreeRealLabStage(props) {
  var bench = props.bench || [];
  var reaction = props.reaction || null;
  var running = !!props.running;
  var done = !!props.done;
  var result = props.result || null;
  var heatLevel = props.heatLevel || 0; // 0=off, 1=low, 2=roar
  var stirRpm = props.stirRpm || 0;
  var electrodesOn = !!props.electrodesOn;
  var isLight = props.T && props.T.isLight;

  var containerRef = useRef(null);
  var canvasRef = useRef(null);
  var [webglError, setWebglError] = useState(false);

  // Live simulation state synced into animation loop via ref
  var quality = props.quality || "hd";
  var stateRef = useRef({});
  stateRef.current = {
    bench: bench,
    reaction: reaction,
    running: running,
    done: done,
    result: result,
    heatLevel: heatLevel,
    stirRpm: stirRpm,
    electrodesOn: electrodesOn,
    tempC: props.tempC,
    isLight: isLight,
    quality: quality
  };

  var camCtrlRef = useRef({
    theta: 0.32,
    phi: 1.32,
    radius: 6.9,
    targetTheta: 0.32,
    targetPhi: 1.32,
    targetRadius: 6.9,
    dragging: false,
    axisLocked: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0
  });

  // Items still to be poured; the stage adds them to the beaker one after another
  var pourAnimRef = useRef({ queue: [], startTime: 0 });
  var prevBenchRef = useRef([]);
  useEffect(function() {
    var before = prevBenchRef.current;
    var ids = bench.map(function(b) { return b.id; });
    prevBenchRef.current = ids;
    var pa = pourAnimRef.current;
    var first = pa.queue[0];
    pa.queue = pa.queue.filter(function(b) { return ids.indexOf(b.id) !== -1; })
      .concat(bench.filter(function(b) { return before.indexOf(b.id) === -1; }));
    if (pa.queue[0] !== first) pa.startTime = 0;
  }, [bench]);

  function resetCamera() {
    camCtrlRef.current.targetTheta = 0.32;
    camCtrlRef.current.targetPhi = 1.32;
    camCtrlRef.current.targetRadius = 6.9;
  }

  function zoomCamera(delta) {
    camCtrlRef.current.targetRadius = Math.max(4.0, Math.min(9.5, camCtrlRef.current.targetRadius + delta));
  }

  useEffect(function() {
    var container = containerRef.current;
    var canvas = canvasRef.current;
    if (!container || !canvas || typeof window.THREE === "undefined") {
      setWebglError(true);
      return;
    }

    var THREE = window.THREE;
    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        alpha: true,
        powerPreference: "high-performance"
      });
    } catch (e) {
      setWebglError(true);
      return;
    }

    var appliedQuality = stateRef.current.quality === "eco" ? "eco" : "hd";
    var targetPR = appliedQuality === "eco" ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(targetPR);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    var contextLost = false;
    function onContextLost(e) {
      e.preventDefault();
      contextLost = true;
      cancelAnimationFrame(rafId);
      setWebglError(true);
    }
    function onContextRestored() {
      contextLost = false;
      setWebglError(false);
    }
    canvas.addEventListener("webglcontextlost", onContextLost, false);
    canvas.addEventListener("webglcontextrestored", onContextRestored, false);

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(40, (container.clientWidth || 360) / (container.clientHeight || 300), 0.1, 60);

    var lastW = 0, lastH = 0;
    function syncSize() {
      var w = container.clientWidth || 360;
      var h = container.clientHeight || 300;
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    syncSize();
    var ro = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(syncSize);
      ro.observe(container);
    }
    window.addEventListener("resize", syncSize);

    // Colours are authored in sRGB; the renderer works in linear light
    function lin(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }
    var ownTextures = [];
    function canvasTex(w, h, draw, srgb) {
      var c = document.createElement("canvas");
      c.width = w; c.height = h;
      draw(c.getContext("2d"), w, h);
      var tx = new THREE.CanvasTexture(c);
      if (srgb) tx.encoding = THREE.sRGBEncoding;
      tx.anisotropy = 4;
      ownTextures.push(tx);
      return tx;
    }

    // ── STUDIO ENVIRONMENT: gives glass and metal something real to reflect ──
    var envScene = new THREE.Scene();
    function envPanel(w, h, x, y, z, power, tint) {
      var m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
      m.color.copy(lin(tint || "#ffffff")).multiplyScalar(power);
      var p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
      p.position.set(x, y, z);
      p.lookAt(0, 0, 0);
      envScene.add(p);
    }
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.MeshBasicMaterial({ color: lin("#46525f"), side: THREE.BackSide, toneMapped: false })));
    envPanel(4.4, 6.5, -8, 5, 7, 9, "#f4f9ff");
    envPanel(8, 5, 0, 11, 0, 2.4);
    envPanel(1.1, 8, 10, 3, 4, 7, "#fff1dc");
    envPanel(6, 3, 3, 4, -11, 2.4, "#e6f0fa");
    envPanel(30, 30, 0, -9, 0, 0.12);
    var pmrem = new THREE.PMREMGenerator(renderer);
    var envTarget = pmrem.fromScene(envScene, 0.01);
    pmrem.dispose();
    envScene.traverse(function(o) { if (o.geometry) { o.geometry.dispose(); o.material.dispose(); } });
    scene.environment = envTarget.texture;

    // ── LIGHTING: one main window light with shadows, a cool back light ──
    var keyLight = new THREE.DirectionalLight(0xfff6ea, 1.6);
    keyLight.position.set(-4.2, 7.5, 4.4);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    keyLight.castShadow = appliedQuality === "hd";
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -3.4; keyLight.shadow.camera.right = 3.4;
    keyLight.shadow.camera.top = 3.4; keyLight.shadow.camera.bottom = -3.4;
    keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 18;
    keyLight.shadow.bias = -0.0008;
    keyLight.shadow.normalBias = 0.03;
    keyLight.shadow.radius = 5;
    scene.add(keyLight);
    var rimLight = new THREE.DirectionalLight(0xbfdcff, 0.55);
    rimLight.position.set(5, 4, -5);
    scene.add(rimLight);
    var burnerLight = new THREE.PointLight(0xff7b00, 0, 4.5, 2);
    burnerLight.position.set(0, -0.75, 0.25);
    scene.add(burnerLight);

    // ── WORKTOP: speckled lab epoxy that fades into the backdrop ──
    var TABLE_Y = -1.78;
    var benchGroup = new THREE.Group();
    scene.add(benchGroup);
    var tableTex = canvasTex(512, 512, function(g, w, h) {
      g.fillStyle = "#8d949b"; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 5200; i++) {
        var v = Math.random();
        g.fillStyle = v < 0.5 ? "rgba(60,66,74,0.32)" : v < 0.9 ? "rgba(170,178,186,0.28)" : "rgba(235,240,245,0.4)";
        var s = 0.6 + Math.random() * 1.6;
        g.fillRect(Math.random() * w, Math.random() * h, s, s);
      }
    }, true);
    tableTex.wrapS = tableTex.wrapT = THREE.RepeatWrapping;
    tableTex.repeat.set(3, 3);
    var tableFade = canvasTex(256, 256, function(g) {
      var gr = g.createRadialGradient(128, 128, 30, 128, 128, 127);
      gr.addColorStop(0, "#fff"); gr.addColorStop(0.45, "#e2e2e2"); gr.addColorStop(1, "#000");
      g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    });
    // The fade uses its own unrepeated UVs, so it is baked into vertex-independent alpha
    var tableMat = new THREE.MeshStandardMaterial({ map: tableTex, roughness: 0.34, metalness: 0, transparent: true, envMapIntensity: 0.55 });
    tableMat.onBeforeCompile = function(sh) {
      sh.uniforms.uFade = { value: tableFade };
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vFadeUv;").replace("#include <uv_vertex>", "#include <uv_vertex>\nvFadeUv = uv;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uFade;\nvarying vec2 vFadeUv;").replace("#include <alphamap_fragment>", "diffuseColor.a *= texture2D(uFade, vFadeUv).r;");
    };
    var tableMesh = new THREE.Mesh(new THREE.PlaneGeometry(15, 15), tableMat);
    tableMesh.rotation.x = -Math.PI / 2;
    tableMesh.position.y = TABLE_Y;
    tableMesh.receiveShadow = true;
    tableMesh.renderOrder = -3;
    benchGroup.add(tableMesh);

    var softDotTex = canvasTex(128, 128, function(g) {
      var gr = g.createRadialGradient(64, 64, 2, 64, 64, 63);
      gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.4, "rgba(255,255,255,0.5)"); gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    });
    function floorSpot(size, color, blending, x, z, order) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: softDotTex, color: color, transparent: true, opacity: 0, blending: blending, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, TABLE_Y + 0.004 * order, z);
      m.renderOrder = order - 3;
      benchGroup.add(m);
      return m;
    }
    // Contact shade under the stand, coloured light that passed through the liquid, burner glow
    floorSpot(3.4, 0x000000, THREE.NormalBlending, 0.1, 0, 1).material.opacity = 0.5;
    var causticSpot = floorSpot(2.5, 0xffffff, THREE.AdditiveBlending, 1.15, -1.1, 2);
    var burnerSpot = floorSpot(3, 0xff9a3c, THREE.AdditiveBlending, 0, 0, 2);

    // ── TRIPOD, GAUZE AND BUNSEN BURNER ──
    function addTo(group, geo, mat, x, y, z, noShadow) {
      var m = new THREE.Mesh(geo, mat);
      m.position.set(x || 0, y || 0, z || 0);
      if (!noShadow) { m.castShadow = true; m.receiveShadow = true; }
      group.add(m);
      return m;
    }
    var upAxis = new THREE.Vector3(0, 1, 0);
    function rodBetween(group, a, b, r, mat) {
      var d = new THREE.Vector3().subVectors(b, a);
      var m = addTo(group, new THREE.CylinderGeometry(r, r, d.length(), 14), mat);
      m.position.copy(a).addScaledVector(d, 0.5);
      m.quaternion.setFromUnitVectors(upAxis, d.normalize());
      return m;
    }
    var steelMat = new THREE.MeshStandardMaterial({ color: lin("#8e979f"), roughness: 0.36, metalness: 0.95 });
    var chromeMat = new THREE.MeshStandardMaterial({ color: lin("#d5dade"), roughness: 0.16, metalness: 1 });
    var brassMat = new THREE.MeshStandardMaterial({ color: lin("#c99a3f"), roughness: 0.28, metalness: 1 });
    var ironMat = new THREE.MeshStandardMaterial({ color: lin("#39424b"), roughness: 0.55, metalness: 0.6 });

    addTo(benchGroup, new THREE.TorusGeometry(0.97, 0.042, 14, 56), steelMat, 0, -0.42, 0).rotation.x = Math.PI / 2;
    for (var li = 0; li < 3; li++) {
      var ang = (li * Math.PI * 2) / 3 + 0.5;
      rodBetween(benchGroup, new THREE.Vector3(Math.cos(ang) * 0.97, -0.42, Math.sin(ang) * 0.97), new THREE.Vector3(Math.cos(ang) * 1.2, TABLE_Y, Math.sin(ang) * 1.2), 0.036, steelMat);
    }
    var gauzeTex = canvasTex(512, 512, function(g) {
      g.clearRect(0, 0, 512, 512);
      for (var k = 4; k < 512; k += 13) {
        g.fillStyle = "#aab3bb"; g.fillRect(k, 0, 4, 512);
        g.fillStyle = "#87919a"; g.fillRect(0, k, 512, 4);
      }
      var gr = g.createRadialGradient(256, 256, 40, 256, 256, 160);
      gr.addColorStop(0, "#7b776e"); gr.addColorStop(0.86, "#6b675f"); gr.addColorStop(1, "rgba(107,103,95,0)");
      g.fillStyle = gr; g.beginPath(); g.arc(256, 256, 160, 0, 7); g.fill();
    }, true);
    var gauzeMat = new THREE.MeshStandardMaterial({ map: gauzeTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.55, metalness: 0.35, emissive: lin("#ff5a14"), emissiveMap: softDotTex, emissiveIntensity: 0 });
    var gauzeMesh = addTo(benchGroup, new THREE.PlaneGeometry(1.94, 1.94), gauzeMat, 0, -0.365, 0);
    gauzeMesh.rotation.x = -Math.PI / 2;

    addTo(benchGroup, new THREE.CylinderGeometry(0.36, 0.45, 0.1, 40), ironMat, 0, TABLE_Y + 0.05, 0);
    addTo(benchGroup, new THREE.CylinderGeometry(0.13, 0.33, 0.1, 40), ironMat, 0, TABLE_Y + 0.15, 0);
    addTo(benchGroup, new THREE.CylinderGeometry(0.1, 0.1, 0.46, 28), chromeMat, 0, -1.4, 0);
    addTo(benchGroup, new THREE.CylinderGeometry(0.15, 0.15, 0.16, 28), brassMat, 0, -1.44, 0);
    addTo(benchGroup, new THREE.CylinderGeometry(0.045, 0.045, 0.02, 16), new THREE.MeshBasicMaterial({ color: 0x05070a }), 0, -1.44, 0.146, true).rotation.x = Math.PI / 2;
    addTo(benchGroup, new THREE.TorusGeometry(0.1, 0.018, 10, 28), chromeMat, 0, -1.17, 0).rotation.x = Math.PI / 2;
    function cable(group, pts, r, mat) {
      return addTo(group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(function(p) { return new THREE.Vector3(p[0], p[1], p[2]); })), 48, r, 9), mat);
    }
    cable(benchGroup, [[0.1, -1.58, 0], [0.45, -1.62, 0.1], [0.9, -1.71, 0.45], [1.7, -1.725, 0.3], [2.6, -1.725, 1.2], [4.4, -1.725, 1.1]], 0.055,
      new THREE.MeshStandardMaterial({ color: lin("#b4532a"), roughness: 0.62, metalness: 0 }));

    // Flame: wavering shell, brightest at its edge as in a real gas flame
    var flameUniforms = { uTime: { value: 0 }, uBlue: { value: 0 }, uPower: { value: 0 } };
    function makeFlame(inner) {
      var pts = [];
      for (var fi = 0; fi <= 22; fi++) {
        var fu = fi / 22;
        pts.push(new THREE.Vector2(Math.max(0.001, inner ? 0.075 * (1 - fu) : (0.095 + 0.05 * Math.sin(fu * 2.4)) * Math.pow(1 - fu, 0.55)), fu));
      }
      var m = new THREE.Mesh(new THREE.LatheGeometry(pts, 26), new THREE.ShaderMaterial({
        uniforms: flameUniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        vertexShader: `uniform float uTime,uBlue; varying float vH; varying vec3 vN,vP;
          void main(){ vH=position.y; vec3 p=position; float w=vH*vH*mix(.075,.03,uBlue);
            p.x+=sin(uTime*13.-vH*7.)*w+sin(uTime*23.+vH*11.)*w*.4; p.z+=cos(uTime*11.-vH*6.)*w;
            p.y*=mix(.95+.07*sin(uTime*9.)+.04*sin(uTime*21.),1.+.02*sin(uTime*31.),uBlue);
            vec4 mv=modelViewMatrix*vec4(p,1.); vP=mv.xyz; vN=normalMatrix*normal; gl_Position=projectionMatrix*mv; }`,
        fragmentShader: `uniform float uBlue,uPower; varying float vH; varying vec3 vN,vP;
          void main(){ float e=1.-abs(dot(normalize(vN),normalize(vP)));
            ${inner ? `vec3 c=mix(vec3(1.,.62,.2),vec3(.35,.85,1.),uBlue); float a=(.2+.5*e)*(1.-smoothstep(.55,1.,vH))*mix(.18,.75,uBlue);`
                    : `vec3 y=mix(vec3(.12,.25,1.),mix(vec3(1.,.72,.22),vec3(1.,.36,.06),vH),smoothstep(.02,.24,vH)); vec3 b=mix(vec3(.08,.2,1.),vec3(.22,.32,1.),vH);
                       vec3 c=mix(y,b,uBlue); float a=mix((.40-.26*e)*smoothstep(0.,.2,vH)+.12,.07+.5*e*e,uBlue)*(1.-smoothstep(.35,1.,vH));`}
            gl_FragColor=vec4(c,a*uPower);
            #include <encodings_fragment>
          }`
      }));
      m.position.y = -1.17;
      m.renderOrder = 1;
      m.frustumCulled = false;
      benchGroup.add(m);
      return m;
    }
    var outerFlame = makeFlame(false);
    var innerFlame = makeFlame(true);

    // ── GLASS BEAKER: one closed profile, so the wall has real thickness ──
    var beakerGroup = new THREE.Group();
    beakerGroup.position.y = -0.35;
    scene.add(beakerGroup);
    var beakerHeight = 2.05;
    var LIQ_BASE = 0.065, LIQ_SPAN = 1.85, LIQ_R = 0.806;
    var glassMats = [], scaleMats = [];
    function glassMaterial(side, base, tint) {
      var m = new THREE.MeshPhysicalMaterial({ color: lin(tint || "#dde5e4"), roughness: 0.03, metalness: 0, envMapIntensity: 0.5, transparent: true, depthWrite: false, side: side });
      m.blending = THREE.CustomBlending;
      m.blendSrc = THREE.OneFactor;
      m.blendDst = THREE.OneMinusSrcAlphaFactor;
      m.onBeforeCompile = function(sh) {
        // Clear face-on, denser at the edges; reflections stay bright however clear the glass is
        sh.fragmentShader = sh.fragmentShader.replace("#include <output_fragment>",
          "float gEdge = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.6);\n" +
          "float gA = " + base.toFixed(3) + " + gEdge * 0.26;\n" +
          "gl_FragColor = vec4(diffuseColor.rgb * gA * 0.42 + reflectedLight.directSpecular * 0.55 + reflectedLight.indirectSpecular * 0.72, gA);");
      };
      m.customProgramCacheKey = function() { return "lcglass" + base; };
      glassMats.push(m);
      return m;
    }
    function glassLathe(profile, spout) {
      var g = new THREE.LatheGeometry(profile.map(function(p) { return new THREE.Vector2(p[0], p[1]); }), 72, Math.PI, Math.PI * 2);
      if (spout) {
        var pa = g.attributes.position;
        for (var vi = 0; vi < pa.count; vi++) {
          var vx = pa.getX(vi), vy = pa.getY(vi), vz = pa.getZ(vi);
          var up = Math.max(0, (vy - (beakerHeight - 0.3)) / 0.3);
          var da = Math.atan2(vx, vz) + Math.PI / 2;
          if (up <= 0 || Math.abs(da) > 1) continue;
          var push = Math.exp(-(da * da) / 0.045) * up * up * 0.17;
          var rr = Math.sqrt(vx * vx + vz * vz) || 1;
          pa.setXYZ(vi, vx * (1 + push / rr), vy + push * 0.12, vz * (1 + push / rr));
        }
      }
      g.computeVertexNormals();
      return g;
    }
    var bH = beakerHeight;
    var beakerProfile = [[0.001, 0], [0.7, 0], [0.785, 0.022], [0.832, 0.075], [0.85, 0.16], [0.855, 1], [0.86, bH - 0.14], [0.878, bH - 0.05], [0.915, bH - 0.012], [0.925, bH + 0.012], [0.912, bH + 0.03], [0.885, bH + 0.018], [0.848, bH - 0.05], [0.822, bH - 0.14], [0.815, 1], [0.812, 0.18], [0.79, 0.1], [0.74, 0.066], [0.66, 0.058], [0.001, 0.058]];
    var beakerGeo = glassLathe(beakerProfile.slice(0, 12), true);
    // The inner wall is drawn before the liquid, or it would show through cloudy mixtures
    var glassInner = new THREE.Mesh(glassLathe(beakerProfile.slice(11), true), glassMaterial(THREE.DoubleSide, 0.02));
    glassInner.renderOrder = 1;
    beakerGroup.add(glassInner);
    var glassBack = new THREE.Mesh(beakerGeo, glassMaterial(THREE.BackSide, 0.035));
    glassBack.renderOrder = 1;
    beakerGroup.add(glassBack);
    var glassFront = new THREE.Mesh(beakerGeo, glassMaterial(THREE.FrontSide, 0.03));
    glassFront.renderOrder = 7;
    beakerGroup.add(glassFront);

    // Printed scale; the marks agree with the liquid level
    var scaleLow = 0.2, scaleHigh = 1.78;
    var scaleTex = canvasTex(256, 768, function(g, w, h) {
      function yOf(ml) { return h - (LIQ_BASE + (ml / 600) * LIQ_SPAN - scaleLow) / (scaleHigh - scaleLow) * h; }
      g.fillStyle = "#fff"; g.strokeStyle = "#fff";
      g.textBaseline = "middle"; g.font = "600 42px sans-serif";
      for (var ml = 50; ml <= 500; ml += 50) {
        var big = ml % 100 === 0;
        g.fillRect(28, yOf(ml) - 2.5, big ? 66 : 38, 5);
        if (big) g.fillText(ml === 500 ? "500 mL" : String(ml), 106, yOf(ml) + 2);
      }
    });
    var scaleGeo = new THREE.CylinderGeometry(0.863, 0.858, scaleHigh - scaleLow, 24, 1, true, -0.22, 0.72);
    [[THREE.FrontSide, 8, 0.9], [THREE.BackSide, 1, 0.35]].forEach(function(cfg) {
      var sm = new THREE.Mesh(scaleGeo, new THREE.MeshBasicMaterial({ map: scaleTex, transparent: true, opacity: cfg[2], side: cfg[0], depthWrite: false, toneMapped: false }));
      scaleMats.push(sm.material);
      sm.position.y = (scaleLow + scaleHigh) / 2;
      sm.renderOrder = cfg[1];
      beakerGroup.add(sm);
    });

    // Frost for the cold pack
    var frostTex = canvasTex(512, 256, function(g, w, h) {
      for (var i = 0; i < 6500; i++) {
        var fy = Math.random();
        g.fillStyle = "rgba(255,255,255," + (0.18 + Math.random() * 0.6 * fy) + ")";
        g.beginPath(); g.arc(Math.random() * w, fy * h, 0.8 + Math.random() * 3.6 * fy, 0, 7); g.fill();
      }
    });
    var frostMat = new THREE.MeshBasicMaterial({ map: frostTex, transparent: true, opacity: 0, depthWrite: false });
    var frostMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.868, 0.862, 1.2, 48, 1, true), frostMat);
    frostMesh.position.y = 0.7;
    frostMesh.renderOrder = 8;
    beakerGroup.add(frostMesh);

    // ── LIQUID: light is absorbed along its path, so it looks deeper in the middle ──
    var liqUniforms = {
      uColor: { value: lin("#cfe6ef") }, uDens: { value: 0.1 }, uTurb: { value: 0 }, uGlow: { value: 0 }, uBg: { value: 0.6 },
      uLevel: { value: 0.1 }, uTime: { value: 0 }, uVortex: { value: 0 }, uWave: { value: 0 }, uOil: { value: 0 }, uOilColor: { value: lin("#e8b21c") }
    };
    var liquidShading = `
      uniform vec3 uColor,uOilColor; uniform float uDens,uTurb,uGlow,uBg,uLevel,uOil;
      varying vec3 vN,vW,vO;
      vec3 studio(vec3 d){ float w=smoothstep(.88,.95,dot(d,normalize(vec3(-.68,.42,.6)))); float t=smoothstep(.8,.95,d.y); float s=smoothstep(.982,.992,dot(d,normalize(vec3(.88,.27,.36))));
        return vec3(.05,.06,.075)+(w*1.5+t*.75+s)*vec3(1.,.98,.95); }
      vec4 liquid(vec3 N,vec3 V,float path){
        float oil=uOil>.004?smoothstep(-.006,.006,vO.y-(uLevel-uOil)):0.;
        vec3 c=mix(uColor,uOilColor,oil); float d=mix(uDens,.62,oil), t=uTurb*(1.-oil);
        vec3 trans=pow(clamp(c,.012,1.),vec3(mix(.35,2.1,d)*path));
        float depth=clamp(vO.y/max(uLevel,.2),0.,1.);
        vec3 clearC=trans*uBg*(1.15-.45*depth);
        float wrap=clamp(dot(N,normalize(vec3(-4.2,7.5,4.4)))*.5+.55,0.,1.);
        vec3 cloudC=c*(.12+.52*wrap)*(1.-.18*depth*(1.-wrap));
        vec3 col=mix(clearC,cloudC,t)+c*uGlow;
        float a=mix(mix(.17,.93,smoothstep(0.,.9,d)*(.55+.45*path)),1.,smoothstep(0.,.65,t));
        if(uOil>.004) col+=(1.-smoothstep(0.,.014,abs(vO.y-(uLevel-uOil))))*.16;
        return vec4(col,a);
      }`;
    var liqN = 6;
    var liquidGeo = new THREE.LatheGeometry([[0.001, LIQ_BASE], [0.66, LIQ_BASE], [0.74, 0.078], [0.785, 0.112], [LIQ_R, 0.185], [LIQ_R, 1]].map(function(p) { return new THREE.Vector2(p[0], p[1]); }), 64);
    liquidGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2);
    var liquidMesh = new THREE.Mesh(liquidGeo, new THREE.ShaderMaterial({
      uniforms: liqUniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `varying vec3 vN,vW,vO; void main(){ vO=position; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(vec3(position.x,position.y<.12?-.6:0.,position.z)); gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: liquidShading + `
        void main(){ if(!gl_FrontFacing) discard; vec3 V=normalize(cameraPosition-vW), N=normalize(vN); float nv=abs(dot(N,V));
          vec4 q=liquid(N,V,mix(.25,1.,nv)); float e=pow(1.-nv,3.);
          q.rgb+=e*studio(reflect(-V,N)*vec3(-1.,1.,-1.))*.35+e*.06; q.a=min(1.,q.a+e*.35);
          q.rgb+=(1.-smoothstep(0.,.022,uLevel-vO.y))*.12;
          gl_FragColor=q;
          #include <tonemapping_fragment>
          #include <encodings_fragment>
        }`
    }));
    liquidMesh.renderOrder = 3;
    beakerGroup.add(liquidMesh);

    var surfaceMesh = new THREE.Mesh(new THREE.RingGeometry(0.0005, LIQ_R, 56, 14), new THREE.ShaderMaterial({
      uniforms: liqUniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `uniform float uTime,uVortex,uWave,uLevel; varying vec3 vN,vW,vO;
        float hgt(vec2 p){ float r=length(p); return -uVortex*exp(-r*r*14.)+uVortex*.12*r+.022*smoothstep(.72,.806,r)
          +uWave*(.012*sin(r*26.-uTime*13.)*exp(-r*1.5)+.007*sin(p.x*13.+uTime*7.)+.006*sin(p.y*17.-uTime*9.)); }
        void main(){ vec2 p=position.xy; float h=hgt(p),e=.012; float hx=hgt(p+vec2(e,0.))-h,hy=hgt(p+vec2(0.,e))-h;
          vec3 o=vec3(p.x,uLevel+h,-p.y); vO=vec3(o.x,uLevel,o.z); vN=normalize(vec3(-hx/e,1.,hy/e));
          vec4 w=modelMatrix*vec4(o,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: liquidShading + `
        void main(){ vec3 V=normalize(cameraPosition-vW), N=normalize(vN); float nv=abs(dot(N,V));
          vec4 q=liquid(N,V,.8); float f=.03+.97*pow(1.-nv,4.); vec3 r=reflect(-V,N); q.rgb+=studio(r)*(f*.8+.05);
          q.rgb+=smoothstep(.75,.806,length(vO.xz))*.10; q.a=min(1.,q.a+f*.4);
          gl_FragColor=q;
          #include <tonemapping_fragment>
          #include <encodings_fragment>
        }`
    }));
    surfaceMesh.frustumCulled = false;
    surfaceMesh.renderOrder = 4;
    beakerGroup.add(surfaceMesh);

    // Invisible core, so the liquid also throws a shadow
    var liquidCaster = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.78, 1, 20), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    liquidCaster.castShadow = true;
    beakerGroup.add(liquidCaster);

    // Magnetic PTFE stir bar
    var stirBar = addTo(beakerGroup, new THREE.CapsuleGeometry(0.05, 0.36, 6, 14), new THREE.MeshStandardMaterial({ color: lin("#f3f4f3"), roughness: 0.35 }), 0, 0.115, 0);
    stirBar.rotation.z = Math.PI / 2;

    // ── SOLIDS: powder heap, settled mud, metal pieces, crystals and curds ──
    function heap(radius, height, seedAmt) {
      var pts = [];
      for (var hi = 0; hi <= 12; hi++) pts.push(new THREE.Vector2(Math.max(0.001, radius * hi / 12), height * Math.pow(Math.cos(hi / 12 * Math.PI / 2), 1.4)));
      var g = new THREE.LatheGeometry(pts, 40), pa = g.attributes.position;
      for (var vi = 0; vi < pa.count; vi++) {
        var x = pa.getX(vi), z = pa.getZ(vi);
        pa.setY(vi, Math.max(0, pa.getY(vi) * (1 + seedAmt * (Math.sin(x * 23) * Math.cos(z * 19) + 0.5 * Math.sin(x * 51 + z * 43)))));
      }
      g.computeVertexNormals();
      return g;
    }
    var powderMat = new THREE.MeshStandardMaterial({ color: lin("#f4f5f6"), roughness: 1, side: THREE.DoubleSide });
    var powderMesh = addTo(beakerGroup, heap(0.62, 0.26, 0.14), powderMat, 0, 0.06, 0);
    var sedimentMat = new THREE.MeshStandardMaterial({ color: lin("#6b4423"), roughness: 0.95, side: THREE.DoubleSide });
    var sedimentMesh = addTo(beakerGroup, heap(0.77, 0.14, 0.12), sedimentMat, 0, 0.066, 0);
    sedimentMesh.visible = false;

    function roughen(g, amt) {
      var pa = g.attributes.position;
      for (var vi = 0; vi < pa.count; vi++) {
        var x = pa.getX(vi), y = pa.getY(vi), z = pa.getZ(vi);
        var k = 1 + amt * Math.sin(x * 91 + y * 57 + z * 73);
        pa.setXYZ(vi, x * k, y * k, z * k);
      }
      g.computeVertexNormals();
      return g;
    }
    var solidGroups = {};
    function solid(id) {
      var g = new THREE.Group();
      g.visible = false;
      beakerGroup.add(g);
      solidGroups[id] = g;
      return g;
    }
    var marbleMat = new THREE.MeshStandardMaterial({ color: lin("#e6e3db"), roughness: 0.6, flatShading: true });
    var gMarble = solid("caco3");
    [[-0.3, 0.2, 0.25, 0.17], [0.22, 0.2, 0.32, 0.15], [0.36, 0.19, -0.16, 0.16], [-0.16, 0.2, -0.32, 0.15], [-0.45, 0.16, -0.05, 0.11]].forEach(function(q) {
      addTo(gMarble, roughen(new THREE.IcosahedronGeometry(q[3], 1), 0.11), marbleMat, q[0], q[1], q[2]).rotation.set(q[0] * 9, q[2] * 7, 0);
    });
    var alumMat = new THREE.MeshStandardMaterial({ color: lin("#e4eef2"), roughness: 0.12, transparent: true, opacity: 0.72, flatShading: true });
    var gAlum = solid("alum");
    [[-0.24, 0.24, 0.24, 0.2], [0.26, 0.21, 0.2, 0.16], [0.05, 0.22, -0.32, 0.18]].forEach(function(q) {
      addTo(gAlum, new THREE.OctahedronGeometry(q[3]), alumMat, q[0], q[1], q[2]).rotation.set(0.5 + q[0], q[2] * 5, 0.4);
    });
    var gFoil = solid("al");
    var foilMat = new THREE.MeshStandardMaterial({ color: lin("#dfe4e8"), roughness: 0.24, metalness: 1, side: THREE.DoubleSide, flatShading: true });
    [[-0.2, 0.26, 0.2, 0.4], [0.25, 0.22, 0, 2], [-0.02, 0.24, -0.3, 4]].forEach(function(q) {
      var fg = new THREE.PlaneGeometry(0.44, 0.38, 7, 7), fp = fg.attributes.position;
      for (var vi = 0; vi < fp.count; vi++) fp.setZ(vi, 0.07 * Math.sin(vi * 12.9 + q[3]) + 0.05 * Math.cos(vi * 4.7));
      fg.computeVertexNormals();
      addTo(gFoil, fg, foilMat, q[0], q[1], q[2]).rotation.set(-1 + q[0], q[3], 0.3);
    });
    var copperMat = new THREE.MeshStandardMaterial({ color: lin("#c8693a"), roughness: 0.24, metalness: 1 });
    var coilPts = [];
    for (var ci = 0; ci <= 90; ci++) coilPts.push([Math.cos(ci * 0.42) * 0.15, -0.42 + ci * 0.0093, Math.sin(ci * 0.42) * 0.15]);
    var gCopper = solid("cu");
    var coil = cable(gCopper, coilPts, 0.021, copperMat);
    coil.position.set(-0.25, 0.27, 0.15);
    coil.rotation.set(0.2, 0.4, 1.45);
    var zincMat = new THREE.MeshStandardMaterial({ color: lin("#a9b3bb"), roughness: 0.42, metalness: 0.95 });
    var gZinc = solid("zn");
    addTo(gZinc, new THREE.BoxGeometry(0.2, 1.25, 0.03), zincMat, 0.36, 0.68, 0.08).rotation.set(0.12, 0.5, -0.38);
    var nailMat = new THREE.MeshStandardMaterial({ color: lin("#8a4a22"), roughness: 0.85, metalness: 0.35 });
    var gNail = solid("fe");
    var nail = new THREE.Group();
    addTo(nail, new THREE.CylinderGeometry(0.04, 0.035, 1.15, 16), nailMat);
    addTo(nail, new THREE.CylinderGeometry(0.1, 0.085, 0.045, 20), nailMat, 0, 0.59, 0);
    addTo(nail, new THREE.ConeGeometry(0.035, 0.13, 16), nailMat, 0, -0.64, 0).rotation.x = Math.PI;
    nail.position.set(0.18, 0.72, 0.18);
    nail.rotation.set(0.14, 0, -0.52);
    gNail.add(nail);

    var tmpDummy = new THREE.Object3D();
    function instanced(geo, mat, n, place) {
      var m = new THREE.InstancedMesh(geo, mat, n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.visible = false;
      beakerGroup.add(m);
      var list = [];
      for (var i = 0; i < n; i++) list.push(place(i));
      m.userData.list = list;
      return m;
    }
    var curdMat = new THREE.MeshStandardMaterial({ color: lin("#fbf8ee"), roughness: 0.85 });
    var curdInst = instanced(roughen(new THREE.IcosahedronGeometry(1, 2), 0.16), curdMat, 70, function() {
      var a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 0.68;
      return { x: Math.cos(a) * r, z: Math.sin(a) * r, h: Math.random(), s: 0.05 + Math.random() * 0.075, a: a, at: Math.random() * 0.6 };
    });
    // Foam body: hundreds of overlapping bubbles that climb the glass and spill over
    var foamMat = new THREE.MeshPhysicalMaterial({ color: lin("#fdf6e4"), roughness: 0.95, emissive: lin("#fdf6e4"), emissiveIntensity: 0.2 });
    var foamInst = instanced(new THREE.SphereGeometry(1, 11, 8), foamMat, 1000, function(i) {
      var a = Math.random() * 6.283, u = i / 1000;
      if (u < 0.45) { var r = Math.sqrt(0.6 + Math.random() * 0.4) * 0.775; return { x: Math.cos(a) * r, z: Math.sin(a) * r, u: u / 0.45, s: 0.035 + Math.pow(Math.random(), 3) * 0.075, part: 0 }; }
      if (u < 0.8) { var v = Math.random(), dr = Math.sqrt(1 - v * v) * 0.88; return { x: Math.cos(a) * dr, z: Math.sin(a) * dr, u: v, s: 0.055 + Math.pow(Math.random(), 3) * 0.08, part: 1 }; }
      var lane = Math.floor(Math.random() * 4) * 1.6 + 0.35 + (Math.random() - 0.5) * 0.5, down = Math.random();
      var fs = (0.05 + Math.random() * 0.05) * (1 - down * 0.35), fr = 0.87 + fs * 0.45 + 0.05 * Math.max(0, 1 - down * 6);
      return { x: Math.cos(lane) * fr, z: Math.sin(lane) * fr, u: down, s: fs, part: 2 };
    });

    // ── POURING: tilted test tube, or a solid dropped in ──
    var pourGroup = new THREE.Group();
    pourGroup.visible = false;
    beakerGroup.add(pourGroup);
    var tubePts = [];
    for (var tb = 0; tb <= 8; tb++) tubePts.push([Math.max(0.001, Math.sin(tb / 8 * Math.PI / 2) * 0.13), 0.13 - Math.cos(tb / 8 * Math.PI / 2) * 0.13]);
    var tubeGeo = glassLathe(tubePts.concat([[0.13, 0.95], [0.155, 0.975]]));
    var pourTilt = new THREE.Group();
    pourGroup.add(pourTilt);
    [[THREE.BackSide, 1], [THREE.FrontSide, 9]].forEach(function(cfg) {
      var tm = new THREE.Mesh(tubeGeo, glassMaterial(cfg[0], cfg[0] === THREE.BackSide ? 0.035 : 0.03));
      tm.position.y = -0.97;
      tm.renderOrder = cfg[1];
      pourTilt.add(tm);
    });
    var pourMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.08, transparent: true, opacity: 0.8 });
    var tubeLiquid = new THREE.Mesh(new THREE.CapsuleGeometry(0.108, 0.62, 6, 18), pourMat);
    tubeLiquid.renderOrder = 5;
    pourTilt.add(tubeLiquid);
    var pourStream = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.02, 1, 12), pourMat);
    pourStream.renderOrder = 5;
    pourGroup.add(pourStream);

    // ── ELECTRODES, POWER SUPPLY AND LED ──
    var electrodeGroup = new THREE.Group();
    electrodeGroup.visible = false;
    scene.add(electrodeGroup);
    var anodeMat = new THREE.MeshStandardMaterial({ color: lin("#c8693a"), roughness: 0.28, metalness: 1 });
    var cathodeMat = new THREE.MeshStandardMaterial({ color: lin("#9aa5ad"), roughness: 0.34, metalness: 1 });
    addTo(electrodeGroup, new THREE.CylinderGeometry(0.05, 0.05, 2.1, 20), anodeMat, -0.38, 0.95, 0);
    addTo(electrodeGroup, new THREE.CylinderGeometry(0.05, 0.05, 2.1, 20), cathodeMat, 0.38, 0.95, 0);
    var plasticMat = new THREE.MeshStandardMaterial({ color: lin("#2b333b"), roughness: 0.6 });
    addTo(electrodeGroup, new THREE.BoxGeometry(1.15, 0.07, 0.17), plasticMat, 0, 1.84, 0);
    addTo(electrodeGroup, new THREE.BoxGeometry(0.95, 0.52, 0.62), new THREE.MeshStandardMaterial({ color: lin("#c9ced2"), roughness: 0.45, metalness: 0.2 }), 2, TABLE_Y + 0.27, -0.1);
    var meterTex = canvasTex(256, 140, function(g) {
      g.fillStyle = "#222a31"; g.fillRect(0, 0, 256, 140);
      g.fillStyle = "#0a1d12"; g.fillRect(16, 16, 138, 62);
      g.fillStyle = "#58ff9a"; g.font = "bold 44px monospace"; g.textBaseline = "middle"; g.fillText("9.0V", 26, 49);
      g.fillStyle = "#cfd6db"; g.font = "bold 20px sans-serif"; g.fillText("DC", 22, 108);
      g.fillStyle = "#59636b"; g.beginPath(); g.arc(204, 48, 27, 0, 7); g.fill();
      g.fillStyle = "#e5e9ec"; g.fillRect(201, 23, 6, 24);
    }, true);
    addTo(electrodeGroup, new THREE.PlaneGeometry(0.85, 0.44), new THREE.MeshStandardMaterial({ map: meterTex, roughness: 0.5, emissiveMap: meterTex, emissive: 0xffffff, emissiveIntensity: 0.35 }), 2, TABLE_Y + 0.27, 0.212, true);
    var redMat = new THREE.MeshStandardMaterial({ color: lin("#c81e1e"), roughness: 0.45 });
    var blackMat = new THREE.MeshStandardMaterial({ color: lin("#1b2026"), roughness: 0.45 });
    addTo(electrodeGroup, new THREE.CylinderGeometry(0.05, 0.05, 0.1, 14), redMat, -0.38, 1.93, 0);
    addTo(electrodeGroup, new THREE.CylinderGeometry(0.05, 0.05, 0.1, 14), blackMat, 0.38, 1.93, 0);
    cable(electrodeGroup, [[-0.38, 1.97, 0], [-0.1, 2.25, -0.15], [0.9, 2.05, -0.4], [1.55, 0.6, -0.4], [1.75, -0.95, -0.2], [1.75, -1.26, -0.1]], 0.024, redMat);
    cable(electrodeGroup, [[0.38, 1.97, 0], [0.75, 2.12, 0.05], [1.35, 1.5, 0], [1.85, 0.2, 0.05], [2.15, -0.95, 0], [2.15, -1.26, -0.1]], 0.024, blackMat);
    var ledMat = new THREE.MeshPhysicalMaterial({ color: lin("#1d8f55"), emissive: lin("#2bff8f"), emissiveIntensity: 0, roughness: 0.1, transparent: true, opacity: 0.88 });
    addTo(electrodeGroup, new THREE.CapsuleGeometry(0.085, 0.09, 8, 20), ledMat, 1.55, TABLE_Y + 0.63, 0.1);
    var ledLight = new THREE.PointLight(0x2bff8f, 0, 3.5, 2);
    ledLight.position.set(1.55, -0.97, 0.35);
    electrodeGroup.add(ledLight);
    var ledHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDotTex, color: lin("#2bff8f"), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    ledHalo.position.set(1.55, TABLE_Y + 0.65, 0.12);
    ledHalo.scale.setScalar(0.95);
    electrodeGroup.add(ledHalo);

    // ── STEAM AND GAS ──
    var cloudTex = canvasTex(128, 128, function(g) {
      for (var k = 0; k < 26; k++) {
        var a = Math.random() * 6.283, r = Math.random() * 34, pr = 14 + Math.random() * 16;
        var x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r;
        var gr = g.createRadialGradient(x, y, 0, x, y, pr);
        gr.addColorStop(0, "rgba(255,255,255,0.17)"); gr.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      }
    });
    var smokePool = [];
    for (var smi = 0; smi < 34; smi++) {
      var smSp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0, depthWrite: false }));
      smSp.visible = false;
      smSp.renderOrder = 10;
      beakerGroup.add(smSp);
      smokePool.push({ sprite: smSp, active: false, life: 0, maxLife: 1 });
    }
    function spawnVapour(color, y, heavy, cap) {
      for (var i = 0; i < Math.min(smokePool.length, cap); i++) {
        var s = smokePool[i];
        if (s.active) continue;
        var a = Math.random() * 6.283, r = Math.random() * 0.5;
        s.active = true; s.life = 0; s.heavy = heavy;
        s.maxLife = heavy ? 3 + Math.random() * 1.2 : 1.5 + Math.random();
        s.sprite.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
        s.a = a; s.vy = heavy ? 0.75 : 0.7 + Math.random() * 0.4;
        s.size = heavy ? 0.75 + Math.random() * 0.4 : 0.4 + Math.random() * 0.3;
        s.spin = (Math.random() - 0.5) * 0.7;
        s.sprite.material.color.copy(lin(color));
        s.sprite.material.rotation = a;
        s.sprite.visible = true;
        return;
      }
    }

    // ── BUBBLES: clear spheres that stay in the liquid and burst at the surface ──
    var particleCount = 110;
    var bubbleInst = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: liqUniforms,
      vertexShader: `varying vec3 vN,vP; void main(){ vec4 mv=modelViewMatrix*instanceMatrix*vec4(position,1.); vP=mv.xyz; vN=normalMatrix*mat3(instanceMatrix)*normal; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform float uTurb; varying vec3 vN,vP; void main(){ vec3 n=normalize(vN),v=normalize(-vP); float e=pow(1.-abs(dot(n,v)),1.7);
        float s=pow(max(dot(n,normalize(vec3(-.45,.65,.6))),0.),26.); gl_FragColor=vec4(vec3(.92,.97,1.),(.05+e*.62+s)*(1.-.45*uTurb)); }`
    }), particleCount);
    bubbleInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    bubbleInst.count = 0;
    bubbleInst.frustumCulled = false;
    bubbleInst.renderOrder = 5;
    beakerGroup.add(bubbleInst);
    var bubbles = [];
    for (var pi = 0; pi < particleCount; pi++) bubbles.push({ active: false });
    function spawnBubble(x, y, z, size, cap) {
      for (var i = 0; i < cap; i++) {
        var p = bubbles[i];
        if (p.active) continue;
        p.active = true; p.x = x; p.y = y; p.z = z; p.s = size * (0.6 + Math.random() * 0.8);
        p.v = 0.55 + p.s * 14 + Math.random() * 0.25; p.top = 0; p.hold = 0.15 + Math.random() * 0.6; p.ph = Math.random() * 6.283;
        return;
      }
    }
    function spawnInDisc(size, cap) {
      var a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 0.68;
      spawnBubble(Math.cos(a) * r, 0.1 + Math.random() * 0.06, Math.sin(a) * r, size, cap);
    }

    // The snapshot button reads the picture right after drawing it
    if (props.captureRef) {
      props.captureRef.current = function() {
        if (contextLost) return null;
        renderer.render(scene, camera);
        return canvas.toDataURL("image/png");
      };
    }

    // ── LIVE STATE ──
    var fill = 0, look = { c: lin("#cfe6ef"), d: 0.1, t: 0 }, target = { c: lin("#cfe6ef"), d: 0.1, t: 0 };
    var tmpC = new THREE.Color();
    var oilNow = 0, foamNow = 0, curdNow = 0, frostNow = 0, sedNow = 0, powderNow = 0, rustNow = 0, plateNow = 0, flameNow = 0, blueNow = 0, vortexNow = 0, waveNow = 0;
    var linCache = {}, themeNow = null;
    function linOf(hex) { return linCache[hex] || (linCache[hex] = lin(hex)); }
    var lastTime = performance.now(), lastRenderTime = 0, rafId = 0;
    var bubbleAcc = 0, vapourAcc = 0, anyActiveParticles = false;
    var rustC = lin("#8a4a22"), ironC = lin("#a7adb2"), zincC = lin("#9aa5ad"), copperC = lin("#c8693a");

    function animate(now) {
      if (contextLost) return;
      rafId = requestAnimationFrame(animate);
      if (document.hidden) { lastTime = now; return; }
      var st = stateRef.current;
      var isEco = st.quality === "eco";
      var qKey = isEco ? "eco" : "hd";
      if (qKey !== appliedQuality) {
        appliedQuality = qKey;
        renderer.setPixelRatio(isEco ? 1 : Math.min(window.devicePixelRatio || 1, 2));
        keyLight.castShadow = !isEco;
        lastW = 0; lastH = 0;
        syncSize();
      }
      var cam = camCtrlRef.current;
      var pour = pourAnimRef.current;
      var active = st.running || st.done;
      var rx = active && st.result ? st.result : null;
      var anim = rx ? rx.anim : null;
      var camConverged = !cam.dragging && Math.abs(cam.targetTheta - cam.theta) < 0.002 && Math.abs(cam.targetPhi - cam.phi) < 0.002 && Math.abs(cam.targetRadius - cam.radius) < 0.005;
      var isIdle = !st.running && st.heatLevel === 0 && st.stirRpm === 0 && !pour.queue.length && !anyActiveParticles && camConverged && Math.abs(look.d - target.d) < 0.01 && flameNow < 0.02;
      var minFrameMs = isEco ? 33 : (isIdle ? 50 : 0);
      if (minFrameMs > 0 && (now - lastRenderTime) < minFrameMs) return;
      lastRenderTime = now;
      var dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      var t = now / 1000;
      function ease(rate) { return 1 - Math.exp(-dt * rate); }

      // 1. Camera
      var ck = ease(8);
      cam.theta += (cam.targetTheta - cam.theta) * ck;
      cam.phi += (cam.targetPhi - cam.phi) * ck;
      cam.radius += (cam.targetRadius - cam.radius) * ck;
      var effTheta = cam.theta + (cam.dragging ? 0 : Math.sin(t * 0.45) * 0.03);
      camera.position.set(cam.radius * Math.sin(cam.phi) * Math.sin(effTheta), cam.radius * Math.cos(cam.phi) + 0.3, cam.radius * Math.sin(cam.phi) * Math.cos(effTheta));
      camera.lookAt(0, 0.22, 0);

      // 2. Theme
      if (st.isLight !== themeNow) {
        // On a bright background glass shows as darker edges, not as a white glow
        themeNow = st.isLight;
        glassMats.forEach(function(m) { m.color.copy(lin(st.isLight ? "#5d747c" : "#dde5e4")); m.envMapIntensity = st.isLight ? 0.16 : 0.5; });
        scaleMats.forEach(function(m) { m.color.copy(lin(st.isLight ? "#33424c" : "#ffffff")); });
        outerFlame.material.blending = innerFlame.material.blending = st.isLight ? THREE.NormalBlending : THREE.AdditiveBlending;
      }
      tableMat.color.setScalar(st.isLight ? 0.95 : 0.13);
      liqUniforms.uBg.value = st.isLight ? 0.8 : 0.42;

      // 3. Pouring queue: each item is added in turn
      if (st.running && pour.queue.length) pour.queue = [];
      var pouring = pour.queue[0] || null, pk = 0;
      if (pouring) {
        if (!pour.startTime) pour.startTime = now;
        pk = (now - pour.startTime) / 900;
        if (pk >= 1) { pour.queue.shift(); pour.startTime = pour.queue.length ? now : 0; pouring = pour.queue[0] || null; pk = 0; }
      }
      var ids = [], waiting = pour.queue.map(function(b) { return b.id; });
      for (var bi = 0; bi < st.bench.length; bi++) {
        var wi = waiting.indexOf(st.bench[bi].id);
        if (wi === -1 || (wi === 0 && pk > 0.28)) ids.push(st.bench[bi].id);
      }

      // 4. What is in the beaker
      var liquids = 0, sw = 0, maxD = 0, maxT = 0, dryPowder = null, hasOil = false;
      target.c.setRGB(0, 0, 0);
      for (var ii = 0; ii < ids.length; ii++) {
        var lk = REAL_LIFE_LOOKS[ids[ii]] || REAL_LIFE_LOOKS.h2o;
        if (!lk.kind) liquids++;
        if (lk.kind === "powder") dryPowder = lk;
        if (ids[ii] === "oil") { hasOil = true; continue; }
        if (lk.d == null) continue;
        var wgt = lk.d * lk.d + 0.02;
        tmpC.copy(linOf(lk.c)).multiplyScalar(wgt);
        target.c.add(tmpC);
        sw += wgt; maxD = Math.max(maxD, lk.d); maxT = Math.max(maxT, lk.t);
      }
      if (sw > 0) target.c.multiplyScalar(1 / sw); else target.c.copy(linOf(hasOil ? "#e8b21c" : "#cfe6ef"));
      target.d = sw > 0 ? maxD * (liquids > 1 ? 0.88 : 1) : (hasOil ? 0.7 : 0.1);
      target.t = maxT * (liquids > 1 ? 0.9 : 1);
      // Phenolphthalein is colourless until it meets a base
      if (ids.indexOf("phenol") !== -1 && (ids.indexOf("naoh") !== -1 || ids.indexOf("nh3") !== -1)) { target.c.copy(linOf("#e0147f")); target.d = 0.85; target.t = 0; }
      if (rx && REAL_LIFE_RESULT_LOOKS[rx.id]) {
        var rl = REAL_LIFE_RESULT_LOOKS[rx.id];
        target.c.copy(linOf(rl.c)); target.d = rl.d; target.t = rl.t;
      }
      var targetFill = liquids === 0 ? 0 : Math.min(0.74, 0.2 + liquids * 0.17 + (ids.length - liquids) * 0.03);
      fill += (targetFill - fill) * ease(3.4);
      var hasLiquid = fill > 0.035;
      var lc = ease(fill < 0.08 ? 30 : rx ? 1.5 : 3);
      look.c.lerp(target.c, lc); look.d += (target.d - look.d) * lc; look.t += (target.t - look.t) * lc;
      var level = Math.max(0.19, LIQ_BASE + fill * LIQ_SPAN);
      var boiling = hasLiquid && st.heatLevel > 0 && st.tempC > 92;

      liquidMesh.visible = surfaceMesh.visible = liquidCaster.visible = hasLiquid;
      if (hasLiquid) {
        if (Math.abs(level - liqUniforms.uLevel.value) > 0.0005) {
          var lp = liquidGeo.attributes.position;
          for (var vi = liqN - 1; vi < lp.count; vi += liqN) lp.setY(vi, level);
          lp.needsUpdate = true;
        }
        liquidCaster.scale.y = level - 0.06;
        liquidCaster.position.y = 0.06 + (level - 0.06) / 2;
      }
      vortexNow += ((st.stirRpm > 0 ? Math.min(0.34, level * 0.32) : 0) - vortexNow) * ease(2.5);
      waveNow += (((pouring && pk > 0.28) ? 1.5 : boiling ? 1.8 : st.running ? 1 : st.stirRpm > 0 ? 0.5 : 0.08) - waveNow) * ease(4);
      oilNow += ((hasOil && !rx && ids.length > 1 && liquids > 1 ? fill * LIQ_SPAN * 0.42 : 0) - oilNow) * ease(3);
      liqUniforms.uColor.value.copy(look.c);
      liqUniforms.uDens.value = look.d;
      liqUniforms.uTurb.value = look.t;
      liqUniforms.uLevel.value = level;
      liqUniforms.uTime.value = t % 1000;
      liqUniforms.uVortex.value = vortexNow;
      liqUniforms.uWave.value = waveNow;
      liqUniforms.uOil.value = oilNow;
      causticSpot.material.color.copy(look.c);
      causticSpot.material.opacity = hasLiquid ? (1 - look.t * 0.85) * (st.isLight ? 0.22 : 0.3) : 0;

      // 5. Burner
      flameNow += ((st.heatLevel > 0 ? 1 : 0) - flameNow) * ease(7);
      blueNow += ((st.heatLevel === 2 ? 1 : 0) - blueNow) * ease(5);
      outerFlame.visible = innerFlame.visible = flameNow > 0.03;
      flameUniforms.uTime.value = t % 1000;
      flameUniforms.uBlue.value = blueNow;
      flameUniforms.uPower.value = flameNow;
      outerFlame.scale.set(1 + blueNow * 0.45, (0.68 + blueNow * 0.12) * flameNow, 1 + blueNow * 0.45);
      innerFlame.scale.set(1, (0.2 + blueNow * 0.2) * flameNow, 1);
      burnerLight.color.setRGB(1 - blueNow * 0.65, 0.55 + blueNow * 0.1, 0.18 + blueNow * 0.82);
      burnerLight.intensity = flameNow * (1.3 + Math.sin(t * 24) * 0.12 + Math.sin(t * 37) * 0.08);
      burnerSpot.material.color.copy(burnerLight.color);
      burnerSpot.material.opacity = flameNow * 0.2;
      gauzeMat.emissiveIntensity += ((st.heatLevel === 2 ? 1.5 : st.heatLevel === 1 ? 0.35 : 0) - gauzeMat.emissiveIntensity) * ease(0.9);

      // 6. Stir bar
      if (st.stirRpm > 0) stirBar.rotation.y += dt * 26;

      // 7. Solids
      for (var sid in solidGroups) {
        var sg = solidGroups[sid];
        // With the electrodes on, the metals are the electrodes themselves
        var on = st.bench.some(function(b) { return b.id === sid; }) && !(st.electrodesOn && (sid === "cu" || sid === "zn" || sid === "fe")) && waiting.indexOf(sid) <= 0;
        if (on && !sg.visible) sg.position.y = 2.6;
        sg.visible = on;
        if (on && sg.position.y > 0) {
          sg.position.y = Math.max(0, sg.position.y - dt * (hasLiquid && sg.position.y < level ? 2.2 : 6));
          if (sg.position.y < level && hasLiquid) waveNow = Math.max(waveNow, 1.6);
        }
        var gone = rx && ((sid === "alum" && rx.id === "fitkari_water") || (sid === "al" && rx.id === "drain_cleaner_3") || (sid === "caco3" && rx.id === "acid_rain_marble"));
        var want = gone ? (sid === "caco3" ? 0.72 : 0.45) : 1;
        sg.scale.setScalar(sg.scale.x + (want - sg.scale.x) * ease(0.7));
      }
      rustNow += ((rx && rx.id === "rust_removal" ? 1 : 0) - rustNow) * ease(0.8);
      nailMat.color.copy(rustC).lerp(ironC, rustNow);
      nailMat.metalness = 0.35 + rustNow * 0.6; nailMat.roughness = 0.85 - rustNow * 0.5;
      powderNow += ((dryPowder && !hasLiquid ? 1 : 0) - powderNow) * ease(3);
      powderMesh.visible = powderNow > 0.03;
      if (dryPowder) powderMat.color.copy(linOf(dryPowder.c));
      powderMesh.scale.set(0.5 + powderNow * 0.5, powderNow, 0.5 + powderNow * 0.5);
      sedNow += ((rx && rx.id === "fitkari_water" ? 1 : 0) - sedNow) * ease(0.6);
      sedimentMesh.visible = sedNow > 0.03 && hasLiquid;
      sedimentMesh.scale.y = Math.max(0.01, sedNow);

      // Curds (paneer, soap): form in the liquid and float upward
      curdNow += ((anim === "curdle" ? 1 : 0) - curdNow) * ease(anim === "curdle" ? 0.8 : 6);
      curdInst.visible = curdNow > 0.02 && hasLiquid;
      if (curdInst.visible) {
        curdInst.userData.list.forEach(function(q, i) {
          var g = Math.max(0, Math.min(1, (curdNow - q.at) * 3));
          var y = 0.16 + (level - 0.24) * (1 - Math.pow(1 - q.h, 1 + curdNow * 1.6));
          tmpDummy.position.set(q.x * Math.cos(t * 0.1) - q.z * Math.sin(t * 0.1), y + Math.sin(t * 0.8 + q.a) * 0.01, q.z * Math.cos(t * 0.1) + q.x * Math.sin(t * 0.1));
          tmpDummy.rotation.set(q.a, q.a * 2, 0);
          tmpDummy.scale.setScalar(Math.max(0.0001, q.s * g));
          tmpDummy.updateMatrix();
          curdInst.setMatrixAt(i, tmpDummy.matrix);
        });
        curdInst.instanceMatrix.needsUpdate = true;
      }

      // Foam eruption: climbs from the surface, domes over the rim, runs down the outside
      var erupt = anim === "foam_erupt";
      foamNow += ((erupt ? 1 : 0) - foamNow) * ease(erupt ? 0.85 : 6);
      foamInst.visible = foamNow > 0.02;
      if (foamInst.visible) {
        foamMat.color.copy(linOf(rx && rx.id === "kitchen_volcano" ? "#f8d3e4" : "#fbf0cf"));
        foamMat.emissive.copy(foamMat.color);
        var climb = Math.min(1, foamNow / 0.55), dome = Math.max(0, Math.min(1, (foamNow - 0.42) / 0.3)), spill = Math.max(0, Math.min(1, (foamNow - 0.6) / 0.38));
        foamInst.userData.list.forEach(function(q, i) {
          var g = 0, y = 0;
          if (q.part === 0) { y = level + (beakerHeight - level) * q.u; g = Math.max(0, Math.min(1, (climb - q.u) * 6)); }
          else if (q.part === 1) { y = beakerHeight - 0.02 + q.u * 0.5 * dome; g = Math.min(1, dome * 1.6); }
          else { y = beakerHeight + 0.02 - q.u * 1.5; g = Math.max(0, Math.min(1, (spill - q.u) * 5)); }
          tmpDummy.position.set(q.x, y + Math.sin(t * 2.4 + i) * 0.008 * (st.running ? 1.8 : 0.4), q.z);
          tmpDummy.rotation.set(0, 0, 0);
          tmpDummy.scale.setScalar(Math.max(0.0001, q.s * g));
          tmpDummy.updateMatrix();
          foamInst.setMatrixAt(i, tmpDummy.matrix);
        });
        foamInst.instanceMatrix.needsUpdate = true;
      }
      frostNow += ((anim === "endo_freeze" ? 1 : 0) - frostNow) * ease(1);
      frostMesh.visible = frostNow > 0.01;
      frostMat.opacity = frostNow * 0.85;

      // 8. Electrodes
      electrodeGroup.visible = st.electrodesOn;
      if (st.electrodesOn) {
        var ledOn = anim === "battery_led" ? 1 : 0;
        ledMat.emissiveIntensity += (ledOn * 2.6 - ledMat.emissiveIntensity) * ease(5);
        ledLight.intensity = ledMat.emissiveIntensity * 0.6;
        ledHalo.material.opacity = ledMat.emissiveIntensity * 0.26;
        plateNow += ((anim === "plating" ? 1 : 0) - plateNow) * ease(0.8);
        cathodeMat.color.copy(zincC).lerp(copperC, plateNow);
      }

      // 9. Test tube
      var pl = pouring && (REAL_LIFE_LOOKS[pouring.id] || REAL_LIFE_LOOKS.h2o);
      pourGroup.visible = !!pl && pl.kind !== "solid";
      if (pourGroup.visible) {
        var tilt = Math.sin(Math.min(1, pk * 1.5) * Math.PI / 2) * (pk > 0.85 ? 1 - (pk - 0.85) * 3 : 1);
        pourGroup.position.set(0.42, 2.5, 0.12);
        pourTilt.rotation.z = 0.5 + tilt * 1.25;
        pourMat.color.copy(linOf(pl.c));
        pourMat.opacity = 0.35 + 0.6 * Math.max(pl.d || 0, pl.t || 0, pl.kind === "powder" ? 1 : 0);
        pourMat.roughness = pl.kind === "powder" ? 1 : 0.08;
        var left = 1 - Math.max(0, Math.min(1, (pk - 0.25) / 0.6));
        tubeLiquid.visible = left > 0.04;
        tubeLiquid.scale.set(1, Math.max(0.05, left), 1);
        tubeLiquid.position.y = -0.55 + (1 - left) * 0.38;
        var flow = Math.max(0, Math.min(1, (pk - 0.22) * 9)) * Math.max(0, Math.min(1, (0.9 - pk) * 9));
        var bottom = (hasLiquid ? level : 0.08) - 2.5, len = -bottom * Math.min(1, Math.max(0, (pk - 0.22) * 6));
        pourStream.visible = flow > 0.02;
        pourStream.scale.set(flow, Math.max(0.01, len), flow);
        pourStream.position.set(-0.07, -len / 2, 0);
      }

      // 10. Bubbles and vapour
      var cap = isEco ? 45 : particleCount, vCap = isEco ? 14 : 34;
      var rate = 0, size = 0.018;
      if (hasLiquid) {
        if (anim === "fizz") rate = st.running ? 75 : 12;
        else if (erupt) rate = st.running ? 60 : 8;
        else if (anim === "gas_toxic") rate = st.running ? 40 : 10;
        if (boiling && rate < 45) { rate = st.heatLevel === 2 ? 48 : 14; size = 0.034; }
      }
      bubbleAcc += dt * rate;
      while (bubbleAcc >= 1) { bubbleAcc -= 1; spawnInDisc(size, cap); }
      if (hasLiquid && st.electrodesOn && (anim === "electrolysis" || anim === "battery_led") && Math.random() < dt * (anim === "electrolysis" ? 70 : 16)) {
        // Hydrogen at the cathode, about as much chlorine at the anode
        var side = Math.random() < 0.55 ? 0.38 : -0.38, ea = Math.random() * 6.283;
        spawnBubble(side + Math.cos(ea) * 0.06, 0.28 + Math.random() * Math.max(0.05, level - 0.4), Math.sin(ea) * 0.06, 0.011, cap);
      }
      var vRate = 0, vColor = "#ffffff", heavy = false;
      if (anim === "gas_toxic") { vRate = st.running ? 11 : 4; vColor = rx.color; heavy = true; }
      else if (hasLiquid && st.tempC > 65) vRate = boiling ? 11 : 4;
      vapourAcc += dt * vRate * (isEco ? 0.5 : 1);
      while (vapourAcc >= 1) { vapourAcc -= 1; spawnVapour(vColor, level + 0.08, heavy, vCap); }

      var any = false;
      for (var smj = 0; smj < smokePool.length; smj++) {
        var sm = smokePool[smj];
        if (!sm.active) continue;
        sm.life += dt;
        if (sm.life >= sm.maxLife) { sm.active = false; sm.sprite.visible = false; continue; }
        any = true;
        var sp = sm.life / sm.maxLife, pos = sm.sprite.position;
        if (sm.heavy && pos.y > beakerHeight + 0.1) {
          // Chlorine and chloramine are heavier than air: they roll over the rim and sink
          pos.x += Math.cos(sm.a) * dt * 0.75; pos.z += Math.sin(sm.a) * dt * 0.75; sm.vy -= dt * 0.75;
        } else if (!sm.heavy && pos.y > beakerHeight) { pos.x += Math.sin(t * 1.4 + smj) * dt * 0.25; }
        pos.y += sm.vy * dt;
        sm.sprite.material.rotation += sm.spin * dt;
        sm.sprite.scale.setScalar(sm.size * (1 + sp * 1.6));
        sm.sprite.material.opacity = Math.sin(sp * Math.PI) * (sm.heavy ? 0.8 : 0.42);
      }

      var instCount = 0;
      for (var j = 0; j < bubbles.length; j++) {
        var b = bubbles[j];
        if (!b.active) continue;
        if (b.y < level - b.s * 0.4) { b.y += b.v * dt; b.x += Math.sin(t * 9 + b.ph) * dt * 0.06; b.s *= 1 + dt * 0.35; }
        else { b.y = level - b.s * 0.25; b.top += dt; if (b.top > b.hold) { b.active = false; continue; } }
        any = true;
        tmpDummy.position.set(b.x, b.y, b.z);
        tmpDummy.rotation.set(0, 0, 0);
        tmpDummy.scale.setScalar(b.s);
        tmpDummy.updateMatrix();
        bubbleInst.setMatrixAt(instCount++, tmpDummy.matrix);
      }
      bubbleInst.count = instCount;
      if (instCount) bubbleInst.instanceMatrix.needsUpdate = true;
      anyActiveParticles = any;

      renderer.render(scene, camera);
    }

    rafId = requestAnimationFrame(animate);

    return function() {
      cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      window.removeEventListener("resize", syncSize);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      try {
        scene.traverse(function(obj) {
          if (obj.geometry && typeof obj.geometry.dispose === "function") obj.geometry.dispose();
          if (obj.material) {
            if (Array.isArray(obj.material)) {
              for (var mi = 0; mi < obj.material.length; mi++) {
                if (obj.material[mi] && obj.material[mi].dispose) obj.material[mi].dispose();
              }
            } else if (typeof obj.material.dispose === "function") {
              obj.material.dispose();
            }
          }
        });
        ownTextures.forEach(function(tx) { tx.dispose(); });
        envTarget.dispose();
        if (props.captureRef) props.captureRef.current = null;
        renderer.dispose();
      } catch (e) {}
    };
  }, []);

  function onPointerDown(e) {
    var pt = e.touches ? e.touches[0] : e;
    camCtrlRef.current.dragging = true;
    camCtrlRef.current.axisLocked = e.touches ? null : "orbit";
    camCtrlRef.current.startX = pt.clientX;
    camCtrlRef.current.startY = pt.clientY;
    camCtrlRef.current.lastX = pt.clientX;
    camCtrlRef.current.lastY = pt.clientY;
  }

  function onPointerMove(e) {
    if (!camCtrlRef.current.dragging) return;
    var pt = e.touches ? e.touches[0] : e;
    if (camCtrlRef.current.axisLocked === null) {
      var totalDx = Math.abs(pt.clientX - camCtrlRef.current.startX);
      var totalDy = Math.abs(pt.clientY - camCtrlRef.current.startY);
      if (totalDx < 6 && totalDy < 6) return;
      camCtrlRef.current.axisLocked = totalDx >= totalDy ? "orbit" : "scroll";
    }
    if (camCtrlRef.current.axisLocked === "scroll") return;
    var dx = pt.clientX - camCtrlRef.current.lastX;
    var dy = pt.clientY - camCtrlRef.current.lastY;
    camCtrlRef.current.lastX = pt.clientX;
    camCtrlRef.current.lastY = pt.clientY;
    camCtrlRef.current.targetTheta -= dx * 0.011;
    camCtrlRef.current.targetPhi = Math.max(0.55, Math.min(1.48, camCtrlRef.current.targetPhi - dy * 0.008));
  }

  function onPointerUp() {
    camCtrlRef.current.dragging = false;
    camCtrlRef.current.axisLocked = null;
  }

  return (
    <div
      ref={containerRef}
      onMouseDown={onPointerDown}
      onMouseMove={onPointerMove}
      onMouseUp={onPointerUp}
      onMouseLeave={onPointerUp}
      onTouchStart={onPointerDown}
      onTouchMove={onPointerMove}
      onTouchEnd={onPointerUp}
      style={{
        position: "relative",
        width: "100%",
        height: 325,
        borderRadius: 16,
        overflow: "hidden",
        touchAction: "pan-y",
        cursor: "grab",
        background: isLight
          ? "linear-gradient(to bottom, #dfe7ee 0%, #f3f6f8 48%, #cfd7de 100%)"
          : "radial-gradient(circle at 42% 34%, #33414f 0%, #18212b 48%, #0a0e13 100%)",
        border: "1.5px solid " + (result && result.safety === "danger" ? "#ef4444" : "rgba(0,229,255,0.35)"),
        boxShadow: result && result.safety === "danger"
          ? "0 0 28px rgba(239,68,68,0.35), inset 0 0 24px rgba(239,68,68,0.18)"
          : "0 10px 30px rgba(0,0,0,0.45), inset 0 0 24px rgba(0,229,255,0.08)"
      }}
    >
      {!webglError ? (
        <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
      ) : (
        <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: "#94a3b8", fontSize: 12, padding: 16, textAlign: "center" }}>
          <div style={{ fontSize: 48, marginBottom: 8 }}>⚗️</div>
          <div>3D Lab Simulation Active (2D Compatibility Fallback)</div>
        </div>
      )}

      {/* Top-Left 3D Engine Badge */}
      <div style={{ position: "absolute", top: 10, left: 10, display: "flex", gap: 6, alignItems: "center", pointerEvents: "none" }}>
        <span data-dark="1" style={{ padding: "3px 8px", borderRadius: 6, background: "rgba(6,10,22,0.78)", border: "1px solid rgba(0,229,255,0.45)", color: "#00e5ff", fontSize: 11, fontWeight: 900, letterSpacing: "0.06em" }}>
          3D WEBGL LAB • DRAG TO ORBIT
        </span>
      </div>

      {/* Top-Right Camera Controls */}
      <div
        onMouseDown={function(e){ e.stopPropagation(); }}
        onTouchStart={function(e){ e.stopPropagation(); }}
        style={{ position: "absolute", top: 8, right: 8, display: "flex", gap: 4 }}
      >
        <button data-dark="1" onClick={function(){ zoomCamera(-0.7); }} title="Zoom In" style={{ width: 26, height: 26, borderRadius: 6, border: "1px solid rgba(255,255,255,0.2)", background: "rgba(10,14,28,0.78)", color: "#e2e8f0", fontSize: 13, fontWeight: 900, cursor: "pointer" }}>+</button>
        <button data-dark="1" onClick={function(){ zoomCamera(0.7); }} title="Zoom Out" style={{ width: 26, height: 26, borderRadius: 6, border: "1px solid rgba(255,255,255,0.2)", background: "rgba(10,14,28,0.78)", color: "#e2e8f0", fontSize: 13, fontWeight: 900, cursor: "pointer" }}>−</button>
        <button data-dark="1" onClick={resetCamera} title="Reset 3D View" style={{ padding: "0 7px", height: 26, borderRadius: 6, border: "1px solid rgba(0,229,255,0.35)", background: "rgba(10,14,28,0.78)", color: "#00e5ff", fontSize: 11, fontWeight: 800, cursor: "pointer" }}>↺</button>
      </div>

      {/* Danger Hazard Banner if Toxic Gas */}
      {result && result.safety === "danger" && (
        <div style={{ position: "absolute", top: 38, left: "50%", transform: "translateX(-50%)", padding: "4px 12px", borderRadius: 99, background: "rgba(220,38,38,0.92)", color: "#fff", fontSize: 11, fontWeight: 900, letterSpacing: "0.06em", whiteSpace: "nowrap", boxShadow: "0 0 16px rgba(239,68,68,0.8)", pointerEvents: "none" }}>
          ☠️ TOXIC GAS ALERT — NEVER MIX AT HOME!
        </div>
      )}

      {/* Bottom-Left Live Vessel Telemetry */}
      <div style={{ position: "absolute", bottom: 8, left: 10, display: "flex", gap: 6, pointerEvents: "none" }}>
        <div data-dark="1" style={{ padding: "3px 8px", borderRadius: 6, background: "rgba(6,10,22,0.82)", border: "1px solid rgba(255,255,255,0.14)", fontSize: 11, fontWeight: 800, color: props.tempC > 60 ? "#fb923c" : props.tempC < 12 ? "#38bdf8" : "#e2e8f0" }}>
          🌡️ {props.tempC.toFixed(0)}°C
        </div>
        <div data-dark="1" style={{ padding: "3px 8px", borderRadius: 6, background: "rgba(6,10,22,0.82)", border: "1px solid rgba(255,255,255,0.14)", fontSize: 11, fontWeight: 800, color: pHColor(props.livePH) }}>
          pH {props.livePH.toFixed(1)}
        </div>
        <div data-dark="1" style={{ padding: "3px 8px", borderRadius: 6, background: "rgba(6,10,22,0.82)", border: "1px solid rgba(255,255,255,0.14)", fontSize: 11, fontWeight: 800, color: "#94a3b8" }}>
          {bench.length}/4
        </div>
      </div>

      {/* Bottom-Right Electrodes / Burner Status */}
      <div style={{ position: "absolute", bottom: 8, right: 10, display: "flex", gap: 4, pointerEvents: "none" }}>
        {heatLevel > 0 && (
          <span style={{ padding: "3px 7px", borderRadius: 6, background: "rgba(249,115,22,0.22)", border: "1px solid #f97316", color: "#fdba74", fontSize: 11, fontWeight: 900 }}>
            🔥 {heatLevel === 2 ? "800°C" : "350°C"}
          </span>
        )}
        {electrodesOn && (
          <span style={{ padding: "3px 7px", borderRadius: 6, background: "rgba(0,230,118,0.18)", border: "1px solid #00e676", color: "#00e676", fontSize: 11, fontWeight: 900 }}>
            ⚡ DC ON
          </span>
        )}
      </div>
    </div>
  );
}

/* ═══ REAL LAB VIEW (3D + REAL-LIFE EXPERIMENTS + HINGLISH TOGGLE) ═══ */
function RealLabView(props) {
  var T = props.T;
  var soundOn = props.soundOn !== false;
  var [mode, setMode] = useState("all");
  var [lang, setLang] = useState(function() {
    try { return localStorage.getItem("labcraft_reallab_lang") || "hi"; } catch(e) { return "hi"; }
  });
  var [quality, setQuality] = useState(function() {
    try { return localStorage.getItem("labcraft_reallab_quality") || "hd"; } catch(e) { return "hd"; }
  });
  var [discovered, setDiscovered] = useState(function() {
    try {
      var s = localStorage.getItem("labcraft_reallab_found");
      return s ? JSON.parse(s) : [];
    } catch(e) { return []; }
  });
  var [bench, setBench] = useState([]);
  var [heatLevel, setHeatLevel] = useState(0); // 0=off, 1=yellow safety, 2=roaring blue
  var [stirRpm, setStirRpm] = useState(0);
  var [electrodesOn, setElectrodesOn] = useState(false);
  var [running, setRunning] = useState(false);
  var [done, setDone] = useState(false);
  var [reactionStage, setReactionStage] = useState(0); // 0=idle, 1=mixing, 2=peak, 3=settled
  var [result, setResult] = useState(null);
  var [tagFilter, setTagFilter] = useState("All");
  var [showRecipes, setShowRecipes] = useState(true);
  var [snapToast, setSnapToast] = useState("");
  var captureRef = useRef(null);
  var rxnTimersRef = useRef([]);

  useEffect(function() {
    try { localStorage.setItem("labcraft_reallab_lang", lang); } catch(e) {}
  }, [lang]);
  useEffect(function() {
    try { localStorage.setItem("labcraft_reallab_quality", quality); } catch(e) {}
  }, [quality]);
  useEffect(function() {
    try { localStorage.setItem("labcraft_reallab_found", JSON.stringify(discovered)); } catch(e) {}
    if (props.onRealFoundChange) props.onRealFoundChange(discovered);
  }, [discovered]);

  // Continuous procedural lab audio synced to equipment & soundOn
  useEffect(function() {
    LabAmbientAudio.update({
      active: true,
      heatLevel: heatLevel,
      stirRpm: stirRpm,
      electrodesOn: electrodesOn,
      soundOn: soundOn
    });
  }, [heatLevel, stirRpm, electrodesOn, soundOn]);

  useEffect(function() {
    return function() {
      LabAmbientAudio.stopAll();
      rxnTimersRef.current.forEach(function(id) { clearTimeout(id); });
      rxnTimersRef.current = [];
    };
  }, []);

  var isHeated = heatLevel > 0;
  var matchInfo = findRealLifeReaction(bench, isHeated, electrodesOn);
  var activeMatch = matchInfo.match;
  var matchHint = matchInfo.hint;

  // Target temperature & smooth thermometer ramping
  var targetTempC = 25 + (heatLevel === 1 ? 75 : heatLevel === 2 ? 195 : 0);
  if ((running || done) && result && typeof result.tempDelta === "number") {
    targetTempC = Math.max(1, targetTempC + result.tempDelta);
  }
  // Watery mixtures cannot get hotter than their boiling point
  if (bench.length > 0) targetTempC = Math.min(heatLevel === 1 ? 72 : 100, targetTempC);
  var [displayTempC, setDisplayTempC] = useState(25);
  var displayTempRef = useRef(25);
  useEffect(function() {
    if (Math.abs(targetTempC - displayTempRef.current) < 0.4) {
      if (displayTempRef.current !== targetTempC) {
        displayTempRef.current = targetTempC;
        setDisplayTempC(targetTempC);
      }
      return;
    }
    var iv = setInterval(function() {
      var cur = displayTempRef.current;
      var diff = targetTempC - cur;
      if (Math.abs(diff) < 0.4) {
        displayTempRef.current = targetTempC;
        setDisplayTempC(targetTempC);
        clearInterval(iv);
        return;
      }
      var next = cur + diff * 0.28;
      displayTempRef.current = next;
      setDisplayTempC(next);
    }, 220);
    return function() { clearInterval(iv); };
  }, [targetTempC]);

  var livePH = 7.0;
  if ((running || done) && result && typeof result.pH === "number") {
    livePH = result.pH;
  } else if (bench.length > 0) {
    var ids = bench.map(function(b){ return b.id; });
    if (ids.indexOf("hcl") !== -1 || ids.indexOf("h2so4") !== -1) livePH = 1.8;
    else if (ids.indexOf("lemon") !== -1 || ids.indexOf("vinegar") !== -1) livePH = 3.2;
    else if (ids.indexOf("naoh") !== -1 || ids.indexOf("bleach") !== -1) livePH = 12.6;
    else if (ids.indexOf("baking_soda") !== -1 || ids.indexOf("antacid") !== -1 || ids.indexOf("nh3") !== -1) livePH = 9.4;
  }

  function clearRxnTimers() {
    rxnTimersRef.current.forEach(function(id) { clearTimeout(id); });
    rxnTimersRef.current = [];
  }

  function addRealItem(item) {
    if (running) return;
    if (bench.find(function(b){ return b.id === item.id; })) {
      removeRealItem(item.id);
      return;
    }
    if (bench.length >= 4) return;
    setBench(function(prev){ return prev.concat(item); });
    setResult(null);
    setDone(false);
    setReactionStage(0);
    playBeep("pour");
  }

  function removeRealItem(id) {
    if (running) return;
    setBench(function(prev){ return prev.filter(function(b){ return b.id !== id; }); });
    setResult(null);
    setDone(false);
    setReactionStage(0);
    playBeep("tick");
  }

  function clearBench() {
    clearRxnTimers();
    setBench([]);
    setResult(null);
    setDone(false);
    setRunning(false);
    setReactionStage(0);
    setHeatLevel(0);
    setStirRpm(0);
    setElectrodesOn(false);
    playBeep("tick");
  }

  function loadRecipePreset(rxn) {
    clearRxnTimers();
    var loaded = rxn.r.map(function(id) {
      return REAL_LIFE_ITEMS.find(function(it){ return it.id === id; });
    }).filter(Boolean);
    setBench(loaded);
    setHeatLevel(rxn.needsHeat ? 2 : 0);
    setElectrodesOn(!!rxn.needsElectrodes);
    setStirRpm(rxn.anim === "curdle" || rxn.anim === "clean_clear" ? 450 : 0);
    setResult(null);
    setDone(false);
    setRunning(false);
    setReactionStage(0);
    playBeep("pour");
  }

  function cycleBurnerDial() {
    setHeatLevel(function(h) {
      var next = (h + 1) % 3;
      if (next > 0) playBeep("flame");
      else playBeep("tick");
      return next;
    });
  }

  function runRealReaction() {
    if (running) return;
    if (bench.length === 0 && heatLevel === 2 && props.triggerHazardEvent) {
      props.triggerHazardEvent("🔥 Dry Beaker Thermal Shock!", "Heating an empty 3D beaker at Blue Roar (200°C+) can crack borosilicate glass.");
      return;
    }
    if (!activeMatch) return;
    clearRxnTimers();
    var rxn = activeMatch;
    if (rxn.safety === "danger" && !props.ppeEnabled && props.triggerHazardEvent) {
      props.triggerHazardEvent("☠️ Toxic Gas Exposure!", rxn.explain || "Never mix incompatible household cleaners like bleach + acid or ammonia!");
    }
    setRunning(true);
    setDone(false);
    setResult(rxn);
    setReactionStage(1);
    playBeep("pour");

    // Stage 2: Peak Reaction (1.0s)
    var tPeak = setTimeout(function() {
      setReactionStage(2);
      if (rxn.anim === "foam_erupt") {
        if (window._labSoundOn) playFoamEruption();
        triggerHaptic("explode");
      } else if (rxn.safety === "danger" || rxn.anim === "gas_toxic") {
        playBeep("whoosh");
        triggerHaptic("explode");
      } else if (rxn.anim === "battery_led" || rxn.anim === "electrolysis" || rxn.anim === "plating") {
        if (window._labSoundOn) playGlowTone();
        triggerHaptic("react");
      } else if (rxn.anim === "curdle" || rxn.anim === "clean_clear" || rxn.anim === "precipitate") {
        playBeep("precip");
      } else {
        playBeep("fizz");
      }
    }, 1000);

    // Stage 3: Settled / Equilibrium & Observation Card (3.5s)
    var tDone = setTimeout(function() {
      setReactionStage(3);
      setRunning(false);
      setDone(true);
      setDiscovered(function(prev) {
        return prev.indexOf(rxn.id) !== -1 ? prev : prev.concat(rxn.id);
      });
      if (props.awardXP) {
        props.awardXP(50, "reallab:" + rxn.id, "3D Lab: " + rxn.name);
      }
      if (rxn.safety !== "safe" && props.ppeEnabled && props.awardXP) {
        props.awardXP(15, "ppe_real:" + rxn.id, "Safety First PPE Bonus");
      }
      if (props.markDailyBonusDone && getDailyBonusMission().id === "daily_reallab") {
        props.markDailyBonusDone();
      }
      if (props.activeMission && props.activeMission.targetTab === "reallab" && props.activeMission.realLabId === rxn.id && props.completeMission) {
        var cOk = true;
        if (props.activeMission.constraintType === "require_ppe" && !props.ppeEnabled) cOk = false;
        if (props.activeMission.constraintType === "no_heat" && heatLevel > 0) cOk = false;
        props.completeMission(props.activeMission.id, cOk ? 3 : 2);
      }
      if (rxn.safety !== "danger") {
        try { triggerConfettiBurst(); } catch(e) {}
      }
    }, 3500);

    rxnTimersRef.current = [tPeak, tDone];
  }

  function captureLabSnapshot() {
    var glDataUrl = captureRef.current ? captureRef.current() : null;
    if (!glDataUrl) return;
    playBeep("shutter");
    var img = new Image();
    img.onload = function() {
      var cw = 720, ch = 880;
      var c = document.createElement("canvas");
      c.width = cw; c.height = ch;
      var ctx = c.getContext("2d");

      var grad = ctx.createLinearGradient(0, 0, 0, ch);
      grad.addColorStop(0, "#0b132b");
      grad.addColorStop(1, "#050814");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, cw, ch);

      ctx.strokeStyle = result && result.safety === "danger" ? "#ef4444" : "#00e5ff";
      ctx.lineWidth = 4;
      ctx.strokeRect(14, 14, cw - 28, ch - 28);

      ctx.fillStyle = "#00e5ff";
      ctx.font = "bold 22px sans-serif";
      ctx.fillText("LABCRAFT 3D • LAB REPORT SNAPSHOT", 36, 56);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "16px sans-serif";
      ctx.fillText("Temp: " + displayTempC.toFixed(0) + "°C   |   pH: " + livePH.toFixed(1) + "   |   Vessel: " + bench.length + "/4", 36, 84);

      var fit = Math.max((cw - 72) / img.width, 440 / img.height);
      var srcW = (cw - 72) / fit, srcH = 440 / fit;
      ctx.drawImage(img, (img.width - srcW) / 2, (img.height - srcH) / 2, srcW, srcH, 36, 104, cw - 72, 440);
      ctx.strokeStyle = "rgba(0,229,255,0.4)";
      ctx.lineWidth = 2;
      ctx.strokeRect(36, 104, cw - 72, 440);

      var titleText = result ? (isHi ? result.nameHi : result.name) : "Custom 3D Lab Vessel";
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 26px sans-serif";
      ctx.fillText(titleText.slice(0, 42), 36, 592);

      if (result) {
        ctx.fillStyle = "#7dd3fc";
        ctx.font = "bold 20px monospace";
        ctx.fillText((result.eq || "").slice(0, 52), 36, 632);

        ctx.fillStyle = "#cbd5e1";
        ctx.font = "18px sans-serif";
        var note = isHi ? result.explainHi : result.explain;
        var words = (note || "").split(" ");
        var line = "", ly = 678;
        for (var wi = 0; wi < words.length; wi++) {
          var test = line + words[wi] + " ";
          if (ctx.measureText(test).width > cw - 72) {
            ctx.fillText(line, 36, ly);
            line = words[wi] + " ";
            ly += 26;
            if (ly > 800) break;
          } else {
            line = test;
          }
        }
        if (ly <= 800 && line) ctx.fillText(line, 36, ly);
      } else {
        ctx.fillStyle = "#94a3b8";
        ctx.font = "18px sans-serif";
        ctx.fillText("Reagents: " + (bench.map(function(b){ return b.name; }).join(" + ") || "Empty Beaker"), 36, 636);
      }

      ctx.fillStyle = "#00e676";
      ctx.font = "bold 16px sans-serif";
      ctx.fillText("🧪 Simulated in LabCraft 3D WebGL Lab", 36, 844);

      var cardUrl = c.toDataURL("image/png");
      var shareText = result ? (result.name + " (" + result.eq + ") — Tested in LabCraft 3D!") : "Check out my 3D Chemistry Lab setup!";
      shareImageToSocial(cardUrl, shareText, "LabCraft 3D Snapshot", function() {
        setSnapToast("📸 Snapshot Saved & Ready!");
        setTimeout(function() { setSnapToast(""); }, 2400);
      });
    };
    img.src = glDataUrl;
  }

  var modeRxns = REAL_LIFE_RXNS.filter(function(r) {
    return mode === "all" ? true : r.mode === mode;
  });

  var filteredItems = REAL_LIFE_ITEMS.filter(function(it) {
    return tagFilter === "All" ? true : it.tag === tagFilter;
  });

  var isHi = lang === "hi";

  return (
    <div style={{ padding: "8px 12px 24px", maxWidth: 560, margin: "0 auto" }}>
      {/* Top Banner + PPE + Snapshot + Quality + Language Toggle */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 900, color: "#00e5ff", letterSpacing: "0.04em" }}>
            🔬 3D REAL LIFE LAB
          </div>
          <div style={{ fontSize: 11, color: T.textDim }}>
            {discovered.length}/{REAL_LIFE_RXNS.length} Real-Life Experiments Discovered
          </div>
        </div>
        <div style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap" }}>
          {props.togglePPE && (
            <button
              onClick={props.togglePPE}
              style={{
                padding: "5px 8px", borderRadius: 99,
                border: "1px solid " + (props.ppeEnabled ? "#00e676" : "#ef4444"),
                background: props.ppeEnabled ? "rgba(0,230,118,0.14)" : "rgba(239,68,68,0.14)",
                color: props.ppeEnabled ? "#00e676" : "#f87171",
                fontSize: 11, fontWeight: 900, cursor: "pointer", fontFamily: "inherit"
              }}
            >
              🥽 {props.ppeEnabled ? "PPE" : "NO PPE"}
            </button>
          )}
          <button
            onClick={captureLabSnapshot}
            title="Capture 3D Lab Snapshot Card"
            style={{
              padding: "5px 8px", borderRadius: 99,
              border: "1px solid rgba(56,189,248,0.45)", background: "rgba(56,189,248,0.12)",
              color: "#7dd3fc", fontSize: 11, fontWeight: 900, cursor: "pointer", fontFamily: "inherit"
            }}
          >
            📸 SNAP
          </button>
          <button
            onClick={function(){ setQuality(quality === "hd" ? "eco" : "hd"); playBeep("tick"); }}
            title="Toggle 3D Graphics Quality"
            style={{
              padding: "5px 8px", borderRadius: 99,
              border: "1px solid rgba(168,85,247,0.45)", background: quality === "hd" ? "rgba(168,85,247,0.16)" : T.surfaceAlt,
              color: quality === "hd" ? "#d8b4fe" : T.textDim, fontSize: 11, fontWeight: 900, cursor: "pointer", fontFamily: "inherit"
            }}
          >
            {quality === "hd" ? "✨ HD" : "⚡ ECO"}
          </button>
          <button
            onClick={function(){ setLang(isHi ? "en" : "hi"); playBeep("tick"); }}
            style={{
              padding: "5px 8px",
              borderRadius: 99,
              border: "1px solid rgba(0,230,118,0.45)",
              background: "rgba(0,230,118,0.12)",
              color: "#00e676",
              fontSize: 11,
              fontWeight: 900,
              cursor: "pointer",
              fontFamily: "inherit"
            }}
          >
            {isHi ? "🗣️ HI" : "🌐 EN"}
          </button>
        </div>
      </div>

      {snapToast && (
        <div style={{ marginBottom: 6, padding: "6px 10px", borderRadius: 8, background: "rgba(0,230,118,0.16)", border: "1px solid #00e676", color: "#00e676", fontSize: 11, fontWeight: 800, textAlign: "center" }}>
          {snapToast}
        </div>
      )}

      {/* Real-Life Mode Selector Pills */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 5, marginBottom: 8 }}>
        {REAL_LIFE_MODES.map(function(m) {
          var active = mode === m.id;
          return (
            <button
              key={m.id}
              onClick={function(){ setMode(m.id); playBeep("tick"); }}
              style={{
                padding: "7px 4px",
                borderRadius: 9,
                border: "1.5px solid " + (active ? "#00e5ff" : T.borderSoft),
                background: active ? "rgba(0,229,255,0.14)" : T.surfaceAlt,
                color: active ? "#00e5ff" : T.textDim,
                cursor: "pointer",
                fontFamily: "inherit",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 2
              }}
            >
              <span style={{ fontSize: 15 }}>{m.icon}</span>
              <span style={{ fontSize: 11, fontWeight: 800, whiteSpace: "nowrap" }}>{m.label}</span>
            </button>
          );
        })}
      </div>

      {/* 3D Three.js Interactive Lab Stage */}
      <ThreeRealLabStage
        bench={bench}
        reaction={activeMatch}
        running={running}
        done={done}
        result={result}
        reactionStage={reactionStage}
        heatLevel={heatLevel}
        stirRpm={stirRpm}
        electrodesOn={electrodesOn}
        tempC={displayTempC}
        livePH={livePH}
        quality={quality}
        captureRef={captureRef}
        T={T}
      />

      {/* 3-Stage Reaction Choreography Status Chips */}
      {(running || done) && result && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 5, marginTop: 8 }}>
          {[
            { st: 1, label: "1. Pour & Mix" },
            { st: 2, label: "2. Peak Reaction" },
            { st: 3, label: "3. Settled" }
          ].map(function(step) {
            var isCur = reactionStage === step.st;
            var isPast = reactionStage > step.st;
            return (
              <div
                key={step.st}
                style={{
                  padding: "5px 6px",
                  borderRadius: 8,
                  textAlign: "center",
                  fontSize: 11,
                  fontWeight: 900,
                  border: "1px solid " + (isCur ? "#00e5ff" : isPast ? "rgba(0,230,118,0.45)" : T.borderSoft),
                  background: isCur ? "rgba(0,229,255,0.16)" : isPast ? "rgba(0,230,118,0.10)" : T.surfaceAlt,
                  color: isCur ? "#00e5ff" : isPast ? "#00e676" : T.textDim
                }}
              >
                {isPast ? "✓ " : isCur ? "● " : ""}{step.label}
              </div>
            );
          })}
        </div>
      )}

      {/* Selected Vessel Chips (up to 4!) */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 8, minHeight: 30 }}>
        {bench.length === 0 ? (
          <span style={{ fontSize: 11, color: T.textDim }}>
            {isHi ? "👇 नीचे से 2–4 घरेलू या लैब चीजें चुनें, या किसी Guided Experiment पर टैप करें:" : "👇 Pick 2–4 items below, or tap any Guided Real-Life Experiment:"}
          </span>
        ) : (
          bench.map(function(b) {
            return (
              <button
                key={b.id}
                onClick={function(){ removeRealItem(b.id); }}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 5,
                  padding: "4px 9px", borderRadius: 99,
                  background: "rgba(0,229,255,0.12)", border: "1px solid rgba(0,229,255,0.4)",
                  color: T.text, fontSize: 11, fontWeight: 800, cursor: "pointer", fontFamily: "inherit"
                }}
              >
                <span>{b.icon}</span>
                <span>{b.name}</span>
                <span style={{ color: "#f87171", fontWeight: 900 }}>✕</span>
              </button>
            );
          })
        )}
        {bench.length > 0 && (
          <button
            onClick={clearBench}
            style={{ marginLeft: "auto", padding: "4px 9px", borderRadius: 99, border: "1px solid rgba(239,68,68,0.4)", background: "rgba(239,68,68,0.12)", color: "#f87171", fontSize: 11, fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}
          >
            Empty Beaker
          </button>
        )}
      </div>

      {/* Tactile 3D Apparatus Controls: Rotary Burner Dial + Electrodes + Stirrer */}
      <div style={{ display: "grid", gridTemplateColumns: "1.35fr 1fr 1fr", gap: 6, marginTop: 8 }}>
        {/* Tactile 3-State Bunsen Burner Rotary Dial */}
        <button
          onClick={cycleBurnerDial}
          style={{
            padding: "7px 8px", borderRadius: 9, cursor: "pointer", fontFamily: "inherit",
            background: heatLevel === 2 ? "rgba(56,189,248,0.16)" : heatLevel === 1 ? "rgba(249,115,22,0.18)" : T.surfaceAlt,
            border: "1.5px solid " + (heatLevel === 2 ? "#38bdf8" : heatLevel === 1 ? "#f97316" : T.borderSoft),
            color: heatLevel === 2 ? "#7dd3fc" : heatLevel === 1 ? "#fdba74" : T.textDim,
            display: "flex", alignItems: "center", gap: 7, textAlign: "left"
          }}
        >
          <span style={{
            width: 22, height: 22, borderRadius: "50%", flexShrink: 0,
            border: "2px solid " + (heatLevel === 2 ? "#38bdf8" : heatLevel === 1 ? "#f97316" : "#64748b"),
            display: "inline-flex", alignItems: "center", justifyContent: "center",
            transform: "rotate(" + (heatLevel === 0 ? "-45deg" : heatLevel === 1 ? "0deg" : "45deg") + ")",
            transition: "transform 0.2s ease"
          }}>
            <span style={{ width: 2, height: 9, background: heatLevel === 2 ? "#38bdf8" : heatLevel === 1 ? "#f97316" : "#94a3b8", borderRadius: 2, transform: "translateY(-3px)" }} />
          </span>
          <div style={{ lineHeight: 1.15 }}>
            <div style={{ fontSize: 11, opacity: 0.8, fontWeight: 800 }}>BURNER DIAL</div>
            <div style={{ fontSize: 11, fontWeight: 900 }}>
              {heatLevel === 0 ? "OFF" : heatLevel === 1 ? "YELLOW" : "BLUE ROAR"}
            </div>
          </div>
        </button>

        {/* 3D Electrodes & LED Rig */}
        <button
          onClick={function(){ setElectrodesOn(!electrodesOn); playBeep("tick"); }}
          style={{
            padding: "8px 6px", borderRadius: 9, cursor: "pointer", fontFamily: "inherit",
            background: electrodesOn ? "rgba(0,230,118,0.16)" : T.surfaceAlt,
            border: "1.5px solid " + (electrodesOn ? "#00e676" : T.borderSoft),
            color: electrodesOn ? "#00e676" : T.textDim,
            fontSize: 11, fontWeight: 900
          }}
        >
          ⚡ {electrodesOn ? "DC: ON" : "DC: OFF"}
        </button>

        {/* 3D Magnetic Stirrer */}
        <button
          onClick={function(){ setStirRpm(function(s){ return s === 0 ? 600 : 0; }); playBeep("tick"); }}
          style={{
            padding: "8px 6px", borderRadius: 9, cursor: "pointer", fontFamily: "inherit",
            background: stirRpm > 0 ? "rgba(168,85,247,0.18)" : T.surfaceAlt,
            border: "1.5px solid " + (stirRpm > 0 ? "#a855f7" : T.borderSoft),
            color: stirRpm > 0 ? "#d8b4fe" : T.textDim,
            fontSize: 11, fontWeight: 900
          }}
        >
          🌀 {stirRpm > 0 ? "600 RPM" : "STIR: OFF"}
        </button>
      </div>

      {/* Smart Guidance Banner & MIX Button */}
      <div style={{ marginTop: 8 }}>
        {matchHint && matchHint.type === "heat" && (
          <div style={{ padding: "6px 10px", marginBottom: 6, borderRadius: 8, background: "rgba(245,158,11,0.15)", border: "1px solid #f59e0b", color: "#fbbf24", fontSize: 11, fontWeight: 800, textAlign: "center" }}>
            🔥 {isHi ? "इस रिएक्शन के लिए HEAT चाहिए! ऊपर 'HEAT' बटन दबाएं।" : "This reaction needs HEAT! Tap the HEAT button above."}
          </div>
        )}
        {matchHint && matchHint.type === "electrodes" && (
          <div style={{ padding: "6px 10px", marginBottom: 6, borderRadius: 8, background: "rgba(0,230,118,0.15)", border: "1px solid #00e676", color: "#00e676", fontSize: 11, fontWeight: 800, textAlign: "center" }}>
            ⚡ {isHi ? "बैटरी/इलेक्ट्रोलिसिस के लिए 'ELECTRODES' चालू करें!" : "Turn ON 'ELECTRODES' above to run current through the cell!"}
          </div>
        )}
        {matchHint && matchHint.type === "add_more" && (
          <div style={{ padding: "6px 10px", marginBottom: 6, borderRadius: 8, background: "rgba(56,189,248,0.14)", border: "1px solid rgba(56,189,248,0.45)", color: "#7dd3fc", fontSize: 11, fontWeight: 700, textAlign: "center" }}>
            💡 {isHi ? "3-Part Combo Tip: इसमें " + matchHint.missing.join(", ").toUpperCase() + " और डालें (" + matchHint.rxn.name + ")!" : "3-Part Combo Tip: Add " + matchHint.missing.join(", ").toUpperCase() + " for " + matchHint.rxn.name + "!"}
          </div>
        )}

        <button
          onClick={runRealReaction}
          disabled={!activeMatch || running}
          style={{
            width: "100%",
            padding: "12px",
            borderRadius: 10,
            border: "none",
            fontFamily: "inherit",
            fontSize: 13,
            fontWeight: 900,
            letterSpacing: "0.06em",
            cursor: activeMatch && !running ? "pointer" : "default",
            background: activeMatch && !running
              ? (activeMatch.safety === "danger" ? "linear-gradient(135deg,#ef4444,#b91c1c)" : "linear-gradient(135deg,#00e676,#00b248)")
              : "rgba(255,255,255,0.06)",
            color: activeMatch && !running ? (activeMatch.safety === "danger" ? "#fff" : "#000") : T.textMute,
            boxShadow: activeMatch && !running ? "0 0 20px rgba(0,230,118,0.35)" : "none"
          }}
        >
          {running
            ? "⚡ SIMULATING IN 3D..."
            : activeMatch
              ? (activeMatch.safety === "danger" ? "⚠️ SIMULATE HAZARD: " + activeMatch.name : "▶ MIX & REACT: " + activeMatch.name)
              : (bench.length < 2 ? "SELECT 2 TO 4 ITEMS TO REACT" : "NO MATCH YET — TRY A PRESET BELOW")}
        </button>
      </div>

      {/* Detailed Real-Life Result Card */}
      {result && done && (
        <div style={{
          marginTop: 10,
          padding: 12,
          borderRadius: 12,
          background: result.safety === "danger" ? "rgba(127,29,29,0.28)" : T.surfaceAlt,
          border: "1.5px solid " + (result.safety === "danger" ? "#ef4444" : result.color),
          animation: "fadeUp 0.35s ease-out"
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 900, color: result.safety === "danger" ? "#f87171" : "#00e5ff", letterSpacing: "0.06em" }}>
                {result.category.toUpperCase()}
              </div>
              <h3 style={{ margin: "2px 0 0", fontSize: 15, fontWeight: 900, color: T.text }}>
                {isHi ? result.nameHi : result.name}
              </h3>
            </div>
            <span style={{
              padding: "3px 8px", borderRadius: 6, fontSize: 11, fontWeight: 900,
              background: result.safety === "danger" ? "#ef4444" : result.safety === "caution" ? "rgba(245,158,11,0.2)" : "rgba(0,230,118,0.18)",
              color: result.safety === "danger" ? "#fff" : result.safety === "caution" ? "#fbbf24" : "#00e676"
            }}>
              {result.safety.toUpperCase()}
            </span>
          </div>

          <div style={{ marginTop: 8, padding: "7px 9px", borderRadius: 8, background: "rgba(0,229,255,0.07)", border: "1px solid rgba(0,229,255,0.2)", fontSize: 12, color: "#7dd3fc", fontWeight: 700 }}>
            {result.eq}
          </div>

          <div style={{ marginTop: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 900, color: "#93c5fd" }}>{isHi ? "विज्ञान (Science):" : "What Happened:"}</div>
            <p style={{ margin: "2px 0 0", fontSize: 12, lineHeight: 1.45, color: T.text }}>{isHi ? result.explainHi : result.explain}</p>
          </div>

          <div style={{ marginTop: 8, padding: "8px 10px", borderRadius: 8, background: "rgba(0,230,118,0.08)", border: "1px solid rgba(0,230,118,0.25)" }}>
            <div style={{ fontSize: 11, fontWeight: 900, color: "#00e676" }}>🌍 {isHi ? "असली जिंदगी में उपयोग / फायदा:" : "REAL-LIFE USE & BENEFIT:"}</div>
            <p style={{ margin: "2px 0 0", fontSize: 12, lineHeight: 1.45, color: T.text }}>{isHi ? result.realLifeHi : result.realLife}</p>
          </div>

          <div style={{ marginTop: 6, fontSize: 11, fontWeight: 700, color: result.safety === "danger" ? "#fca5a5" : "#fbbf24" }}>
            🛡️ {isHi ? result.safetyNoteHi : result.safetyNote}
          </div>
        </div>
      )}

      {/* Reagent Shelf Filter + Grid */}
      <div style={{ marginTop: 12 }}>
        <div style={{ display: "flex", gap: 5, overflowX: "auto", paddingBottom: 6 }}>
          {["All", "Kitchen", "Home", "Indicator", "Lab", "Metal"].map(function(tg) {
            var active = tagFilter === tg;
            return (
              <button
                key={tg}
                onClick={function(){ setTagFilter(tg); playTick(); }}
                style={{
                  padding: "4px 10px", borderRadius: 99, fontSize: 11, fontWeight: 800,
                  border: "1px solid " + (active ? "#00e5ff" : T.borderSoft),
                  background: active ? "rgba(0,229,255,0.16)" : T.surfaceAlt,
                  color: active ? "#00e5ff" : T.textDim,
                  cursor: "pointer", whiteSpace: "nowrap", fontFamily: "inherit"
                }}
              >
                {tg}
              </button>
            );
          })}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 6, maxHeight: 205, overflowY: "auto", padding: 2 }}>
          {filteredItems.map(function(item) {
            var selected = !!bench.find(function(b){ return b.id === item.id; });
            return (
              <button
                key={item.id}
                onClick={function(){ addRealItem(item); }}
                style={{
                  position: "relative",
                  padding: "7px 4px",
                  borderRadius: 9,
                  background: selected ? "rgba(0,229,255,0.2)" : T.surfaceAlt,
                  border: "1.5px solid " + (selected ? "#00e5ff" : T.borderSoft),
                  display: "flex", flexDirection: "column", alignItems: "center", gap: 2,
                  cursor: "pointer", fontFamily: "inherit",
                  opacity: (!selected && bench.length >= 4) ? 0.45 : 1
                }}
              >
                {selected && (
                  <span style={{ position: "absolute", top: 2, right: 3, fontSize: 11, color: "#00e5ff", fontWeight: 900 }}>✓</span>
                )}
                <span style={{ fontSize: 17 }}>{item.icon}</span>
                <span style={{ fontSize: 11, fontWeight: 800, color: item.color, textAlign: "center", lineHeight: 1.1 }}>{item.name}</span>
                <span style={{ fontSize: 11, color: T.textMute }}>{item.formula}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Guided Real-Life Experiments Directory (1-Tap Load into 3D Beaker) */}
      <div style={{ marginTop: 12 }}>
        <button
          onClick={function(){ setShowRecipes(!showRecipes); playTick(); }}
          style={{
            width: "100%", padding: "8px 10px", borderRadius: 8,
            background: "rgba(0,229,255,0.08)", border: "1px dashed rgba(0,229,255,0.35)",
            color: "#00e5ff", fontSize: 11, fontWeight: 900, cursor: "pointer", fontFamily: "inherit"
          }}
        >
          {showRecipes ? "▲ HIDE GUIDED REAL-LIFE EXPERIMENTS (" + modeRxns.length + ")" : "▼ SHOW GUIDED REAL-LIFE EXPERIMENTS (" + modeRxns.length + ")"}
        </button>

        {showRecipes && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
            {modeRxns.map(function(rxn) {
              var isFound = discovered.indexOf(rxn.id) !== -1;
              return (
                <div
                  key={rxn.id}
                  onClick={function(){ loadRecipePreset(rxn); }}
                  style={{
                    padding: "8px 10px",
                    borderRadius: 10,
                    background: rxn.safety === "danger" ? "rgba(239,68,68,0.08)" : T.surfaceAlt,
                    border: "1px solid " + (rxn.safety === "danger" ? "rgba(239,68,68,0.35)" : (isFound ? "rgba(0,230,118,0.35)" : T.borderSoft)),
                    display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8,
                    cursor: "pointer"
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ fontSize: 11, fontWeight: 900, color: rxn.safety === "danger" ? "#f87171" : T.text }}>
                        {isFound ? "✅ " : ""}{isHi ? rxn.nameHi : rxn.name}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: T.textDim, marginTop: 2 }}>
                      {rxn.r.map(function(id){
                        var it = REAL_LIFE_ITEMS.find(function(x){return x.id===id});
                        return it ? (it.icon + " " + it.name) : id;
                      }).join(" + ")}
                      {rxn.needsHeat ? " + 🔥 Heat" : ""}
                      {rxn.needsElectrodes ? " + ⚡ Electrodes" : ""}
                    </div>
                  </div>
                  <span style={{ padding: "4px 8px", borderRadius: 6, background: "rgba(0,229,255,0.14)", color: "#00e5ff", fontSize: 11, fontWeight: 900, flexShrink: 0 }}>
                    LOAD 3D
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}


/* ═══ OPTION B UPGRADE: PERSISTENCE, STREAK CARD & INTERACTIVE GUIDED TOUR ═══ */
const TOUR_STORAGE_KEY = "labcraft_tour_completed_v1";
const LAST_EXP_STORAGE_KEY = "labcraft_last_experiment";

function loadLastExperiment() {
  try {
    var raw = localStorage.getItem(LAST_EXP_STORAGE_KEY);
    if (!raw) return null;
    var parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch (e) { return null; }
}

function saveLastExperiment(data) {
  try {
    var prev = loadLastExperiment() || {};
    var next = Object.assign({}, prev, data, { updatedAt: Date.now() });
    localStorage.setItem(LAST_EXP_STORAGE_KEY, JSON.stringify(next));
    return next;
  } catch (e) { return null; }
}

function getEffectiveStreak(career) {
  var dc = (career && career.dailyChecklist) || {};
  var last = dc.lastCompletedDate;
  // A streak survives until a full day is missed
  if (!last || (last !== getTodayDateKey() && last !== getYesterdayDateKey())) return 0;
  return Number(dc.streak) || 0;
}

const GUIDED_TOUR_STEPS = [
  {
    id: "welcome",
    targetId: "tour-welcome-card",
    title: "Welcome, Chemist! ⚗️",
    body: "Let's run your first glowing reaction right inside the real lab! Tap Start.",
    ctaLabel: "Start Quest",
    interactive: false
  },
  {
    id: "pick_kmno4",
    targetId: "tour-reagent-kmno4",
    title: "Pick Chemical #1",
    body: "Tap ARM on KMnO₄ to add your first reactant to the beaker.",
    interactive: true
  },
  {
    id: "pick_luminol",
    targetId: "tour-reagent-luminol",
    title: "Pick Chemical #2",
    body: "Now tap ARM on Luminol to mix them together!",
    interactive: true
  },
  {
    id: "ignite",
    targetId: "tour-btn-react",
    title: "Trigger the Glow! ✨",
    body: "Tap Mix & React and watch the neon-blue chemiluminescence!",
    interactive: true
  },
  {
    id: "codex",
    targetId: "tour-nav-codex",
    title: "Open Discovery Codex",
    body: "Your discovery is saved here forever. Tap Codex to finish!",
    interactive: true
  }
];

function GuidedTourOverlay(props) {
  var active = props.active;
  var stepIdx = props.stepIdx;
  var steps = props.steps || GUIDED_TOUR_STEPS;
  var waiting = props.waitingForReaction;
  var completeBadge = props.showCompleteBadge;
  var [rect, setRect] = useState(null);
  var [nudgeKey, setNudgeKey] = useState(0);
  var [vp, setVp] = useState({ w: typeof window !== "undefined" ? window.innerWidth : 360, h: typeof window !== "undefined" ? window.innerHeight : 800 });

  var step = steps[stepIdx] || null;

  var measure = useCallback(function(shouldScroll) {
    if (!active || !step || waiting || completeBadge) {
      setRect(function(prev) { return prev === null ? prev : null; });
      return;
    }
    var el = document.querySelector('[data-tour-id="' + step.targetId + '"]');
    if (!el) {
      setRect(function(prev) { return prev === null ? prev : null; });
      return;
    }
    var r = el.getBoundingClientRect();
    var vw = window.innerWidth || 360;
    var vh = window.innerHeight || 800;
    setVp(function(prev) {
      return (Math.abs(prev.w - vw) > 1 || Math.abs(prev.h - vh) > 1) ? { w: vw, h: vh } : prev;
    });
    if (shouldScroll && (r.top < 54 || r.bottom > vh - 76 || r.left < 8 || r.right > vw - 8)) {
      try { el.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" }); } catch (e) {}
      setTimeout(function() {
        var r2 = el.getBoundingClientRect();
        if (r2.width > 0 && r2.height > 0) {
          setRect(function(prev) {
            if (prev && Math.abs(prev.top - r2.top) <= 1 && Math.abs(prev.left - r2.left) <= 1 && Math.abs(prev.width - r2.width) <= 1 && Math.abs(prev.height - r2.height) <= 1) return prev;
            return { top: r2.top, left: r2.left, width: r2.width, height: r2.height };
          });
        }
      }, 360);
      return;
    }
    if (r.width > 0 && r.height > 0) {
      setRect(function(prev) {
        if (prev && Math.abs(prev.top - r.top) <= 1 && Math.abs(prev.left - r.left) <= 1 && Math.abs(prev.width - r.width) <= 1 && Math.abs(prev.height - r.height) <= 1) return prev;
        return { top: r.top, left: r.left, width: r.width, height: r.height };
      });
    }
  }, [active, step, waiting, completeBadge]);

  useEffect(function() {
    if (!active || waiting || completeBadge) return;
    var t1 = setTimeout(function() { measure(true); }, 90);
    var t2 = setTimeout(function() { measure(false); }, 420);
    var t3 = setTimeout(function() { measure(false); }, 820);
    var rafId = 0;
    var onScrollResize = function() {
      if (rafId) return;
      rafId = requestAnimationFrame(function() {
        rafId = 0;
        measure(false);
      });
    };
    window.addEventListener("resize", onScrollResize, { passive: true });
    window.addEventListener("scroll", onScrollResize, { capture: true, passive: true });
    var iv = setInterval(function() { measure(false); }, 1500);
    return function() {
      clearTimeout(t1); clearTimeout(t2); clearTimeout(t3);
      clearInterval(iv);
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onScrollResize);
      window.removeEventListener("scroll", onScrollResize, true);
    };
  }, [active, stepIdx, waiting, completeBadge, measure]);

  if (!active) return null;

  if (completeBadge) {
    return (
      <div data-dark="1" style={{ position: "fixed", inset: 0, zIndex: 9992, background: "rgba(5,8,17,0.72)", backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
        <div style={{ width: "100%", maxWidth: 320, borderRadius: 20, padding: "24px 20px", textAlign: "center", background: "linear-gradient(160deg, rgba(11,18,34,0.97), rgba(6,28,36,0.97))", border: "1.5px solid rgba(0,230,118,0.6)", boxShadow: "0 18px 48px rgba(0,0,0,0.6), 0 0 36px rgba(0,230,118,0.28)", animation: "popIn 0.35s cubic-bezier(0.22,1,0.36,1)" }}>
          <div style={{ fontSize: 44, marginBottom: 8 }}>🏆</div>
          <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.1em", color: "#00e676", marginBottom: 4 }}>TUTORIAL COMPLETE</div>
          <h3 style={{ fontSize: 20, fontWeight: 900, color: "#f8fafc", margin: "0 0 6px" }}>First Reaction Mastered!</h3>
          <p style={{ fontSize: 12.5, color: "#94a3b8", lineHeight: 1.45, margin: "0 0 14px" }}>You earned <strong style={{ color: "#fbbf24" }}>+50 XP</strong> and logged your first discovery in the Codex. Now mix freely!</p>
          <button
            onClick={props.onFinish}
            style={{ width: "100%", minHeight: 44, borderRadius: 12, border: "none", background: "linear-gradient(135deg, #00e676, #38bdf8)", color: "#04120a", fontSize: 13, fontWeight: 900, cursor: "pointer", fontFamily: "inherit", boxShadow: "0 0 20px rgba(0,230,118,0.35)" }}
          >
            Explore Lab Craft 🚀
          </button>
        </div>
      </div>
    );
  }

  if (waiting) {
    return (
      <div data-dark="1" style={{ position: "fixed", bottom: 92, left: "50%", transform: "translateX(-50%)", zIndex: 9990, pointerEvents: "none", padding: "8px 16px", borderRadius: 999, background: "rgba(5,8,17,0.92)", border: "1.5px solid #38bdf8", boxShadow: "0 0 24px rgba(56,189,248,0.45)", color: "#e0f2fe", fontSize: 12, fontWeight: 800, whiteSpace: "nowrap", animation: "toastPop 0.25s ease-out" }}>
        ✨ Watch the reaction unfold...
      </div>
    );
  }

  if (!step) return null;

  var pad = 6;
  var hole = rect ? {
    x: Math.max(2, rect.left - pad),
    y: Math.max(2, rect.top - pad),
    w: Math.min(vp.w - 4, rect.width + pad * 2),
    h: Math.min(vp.h - 4, rect.height + pad * 2)
  } : null;

  var cardW = Math.min(316, vp.w - 24);
  var placeBelow = hole ? (hole.y < vp.h * 0.56) : true;
  if (hole && placeBelow && hole.y + hole.h + 188 > vp.h) placeBelow = false;
  var cardLeft = hole ? Math.max(12, Math.min(vp.w - cardW - 12, hole.x + hole.w / 2 - cardW / 2)) : Math.max(12, (vp.w - cardW) / 2);
  var cardTop = hole ? (placeBelow ? Math.min(vp.h - 178, hole.y + hole.h + 32) : Math.max(14, hole.y - 174)) : Math.max(60, vp.h / 2 - 80);

  var nudgeTarget = function() {
    setNudgeKey(function(k) { return k + 1; });
    try { triggerHaptic("tick"); } catch (e) {}
  };

  return (
    <div data-dark="1" style={{ position: "fixed", inset: 0, zIndex: 9985, pointerEvents: "none" }}>
      {/* Dimmed backdrop with real SVG mask cutout */}
      <svg width={vp.w} height={vp.h} style={{ position: "fixed", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
        <defs>
          <mask id="lc-tour-spotlight-mask">
            <rect x="0" y="0" width={vp.w} height={vp.h} fill="white" />
            {hole && <rect x={hole.x} y={hole.y} width={hole.w} height={hole.h} rx="12" ry="12" fill="black" />}
          </mask>
        </defs>
        <rect x="0" y="0" width={vp.w} height={vp.h} fill="rgba(5, 8, 17, 0.78)" mask="url(#lc-tour-spotlight-mask)" />
      </svg>

      {/* Click-blockers around the hole so outside taps nudge instead of dismissing */}
      {hole ? (
        <React.Fragment>
          <div onClick={nudgeTarget} style={{ position: "fixed", top: 0, left: 0, right: 0, height: Math.max(0, hole.y), pointerEvents: "auto" }} />
          <div onClick={nudgeTarget} style={{ position: "fixed", top: hole.y + hole.h, left: 0, right: 0, bottom: 0, pointerEvents: "auto" }} />
          <div onClick={nudgeTarget} style={{ position: "fixed", top: hole.y, left: 0, width: Math.max(0, hole.x), height: hole.h, pointerEvents: "auto" }} />
          <div onClick={nudgeTarget} style={{ position: "fixed", top: hole.y, left: hole.x + hole.w, right: 0, height: hole.h, pointerEvents: "auto" }} />
        </React.Fragment>
      ) : (
        <div onClick={nudgeTarget} style={{ position: "fixed", inset: 0, pointerEvents: "auto" }} />
      )}

      {/* Glowing animated pulse ring around the active target */}
      {hole && (
        <div
          key={"ring-" + stepIdx + "-" + nudgeKey}
          className={nudgeKey > 0 ? "lc-tour-ring-nudge" : "lc-tour-ring"}
          style={{
            position: "fixed",
            top: hole.y, left: hole.x, width: hole.w, height: hole.h,
            borderRadius: 12,
            border: "2.5px solid #38bdf8",
            pointerEvents: "none",
            boxShadow: "0 0 22px rgba(0,230,118,0.45)"
          }}
        />
      )}

      {/* Floating animated pointing hand aimed at target */}
      {hole && step.interactive && (
        <div style={{
          position: "fixed",
          left: Math.max(24, Math.min(vp.w - 24, hole.x + hole.w / 2)),
          top: placeBelow ? (hole.y + hole.h + 2) : (hole.y - 30),
          fontSize: 24,
          pointerEvents: "none",
          filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.85))",
          animation: placeBelow ? "tourHandBobUp 0.9s ease-in-out infinite" : "tourHandBobDown 0.9s ease-in-out infinite"
        }}>
          {placeBelow ? "👆" : "👇"}
        </div>
      )}

      {/* Coach Tooltip Card */}
      <div
        onClick={function(e) { e.stopPropagation(); }}
        style={{
          position: "fixed",
          left: cardLeft,
          top: cardTop,
          width: cardW,
          pointerEvents: "auto",
          borderRadius: 16,
          padding: "13px 14px",
          background: "rgba(9, 15, 29, 0.95)",
          border: "1.5px solid rgba(56, 189, 248, 0.58)",
          boxShadow: "0 16px 40px rgba(0,0,0,0.65), 0 0 22px rgba(56,189,248,0.2)",
          backdropFilter: "blur(16px)",
          color: "#f8fafc",
          animation: "tabFadeUp 0.24s cubic-bezier(0.22,1,0.36,1)"
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
          <span className="font-mono" style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.08em", color: "#00e676", background: "rgba(0,230,118,0.14)", border: "1px solid rgba(0,230,118,0.35)", padding: "2px 8px", borderRadius: 999 }}>
            STEP {stepIdx + 1} / {steps.length}
          </span>
          <button
            onClick={props.onSkip}
            style={{ background: "transparent", border: "none", color: "#94a3b8", fontSize: 11, fontWeight: 700, cursor: "pointer", padding: "2px 4px", fontFamily: "inherit" }}
          >
            Skip Tour
          </button>
        </div>

        <div style={{ fontSize: 15, fontWeight: 900, color: "#f8fafc", marginBottom: 3, letterSpacing: "-0.01em" }}>
          {step.title}
        </div>
        <div style={{ fontSize: 12, color: "#cbd5e1", lineHeight: 1.4, marginBottom: 11 }}>
          {step.body}
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            {steps.map(function(s, i) {
              var activeDot = i === stepIdx;
              var doneDot = i < stepIdx;
              return (
                <span key={s.id} style={{
                  width: activeDot ? 16 : 6, height: 6, borderRadius: 999,
                  background: doneDot ? "#00e676" : activeDot ? "#38bdf8" : "rgba(148,163,184,0.35)",
                  transition: "transform 0.2s ease, opacity 0.2s ease, background-color 0.2s ease, border-color 0.2s ease"
                }} />
              );
            })}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {stepIdx > 0 && (
              <button
                onClick={props.onBack}
                style={{ minHeight: 34, padding: "0 11px", borderRadius: 10, border: "1px solid rgba(148,163,184,0.3)", background: "rgba(255,255,255,0.06)", color: "#e2e8f0", fontSize: 11, fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}
              >
                Back
              </button>
            )}
            {!step.interactive && (
              <button
                onClick={props.onNext}
                style={{ minHeight: 34, padding: "0 14px", borderRadius: 10, border: "none", background: "linear-gradient(135deg, #00e676, #38bdf8)", color: "#04120a", fontSize: 11.5, fontWeight: 900, cursor: "pointer", fontFamily: "inherit", boxShadow: "0 0 14px rgba(0,230,118,0.32)" }}
              >
                {step.ctaLabel || "Next"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function SmartStreakHeroCard(props) {
  var T = props.T;
  var career = props.career;
  var streak = getEffectiveStreak(career);
  var spotlight = useMemo(function() { return getDailySpotlight(); }, []);
  var nextCase = useMemo(function() {
    try {
      var list = getAllCampaignMissions();
      var camp = (career && career.campaign) || {};
      return list.find(function(m) { return !camp[m.id] || camp[m.id].stars < 1; }) || list[0] || null;
    } catch (e) { return null; }
  }, [career]);
  var lastExp = props.lastExp;
  var [expanded, setExpanded] = useState(false);

  return (
    <div
      data-tour-id="tour-welcome-card"
      style={{
        margin: "8px 12px 4px",
        padding: "9px 11px",
        borderRadius: 14,
        background: T.isLight
          ? "linear-gradient(135deg, rgba(255,255,255,0.92), rgba(240,249,255,0.92))"
          : "linear-gradient(135deg, rgba(11,18,34,0.94), rgba(10,25,40,0.92))",
        border: "1px solid " + (streak > 0 ? "rgba(251,191,36,0.36)" : "rgba(56,189,248,0.28)"),
        boxShadow: T.cardShadow,
        backdropFilter: "blur(14px)"
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0, flex: 1 }}>
          <span
            className={streak > 0 ? "lc-streak-glow" : ""}
            style={{
              display: "inline-flex", alignItems: "center", gap: 4, flexShrink: 0,
              padding: "3px 8px", borderRadius: 999,
              background: streak > 0 ? "rgba(251,191,36,0.16)" : "rgba(148,163,184,0.12)",
              border: "1px solid " + (streak > 0 ? "rgba(251,191,36,0.5)" : "rgba(148,163,184,0.25)"),
              fontSize: 11, fontWeight: 900, color: streak > 0 ? "#fbbf24" : T.textDim
            }}
          >
            <span>🔥</span>
            <span className="tabular-nums">{streak}d</span>
          </span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {nextCase ? ("Next: " + nextCase.title) : (spotlight && spotlight.element ? ("Spotlight: " + spotlight.element.name) : "Ready for discovery!")}
            </div>
            <div style={{ fontSize: 11, color: T.textDim, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {spotlight && spotlight.quest ? spotlight.quest.text : "Mix any 2 chemicals below to begin."}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
          {lastExp && (
            <button
              onClick={props.onResume}
              style={{
                minHeight: 32, padding: "0 10px", borderRadius: 999,
                border: "1px solid rgba(0,230,118,0.45)",
                background: "rgba(0,230,118,0.14)", color: "#00e676",
                fontSize: 11, fontWeight: 900, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap"
              }}
            >
              ▶ Resume
            </button>
          )}
          <button
            onClick={function() { setExpanded(!expanded); playTick(); }}
            aria-label={expanded ? "Collapse daily card" : "Expand daily card"}
            style={{
              width: 30, height: 30, borderRadius: 999,
              border: "1px solid " + T.borderSoft, background: T.surfaceAlt,
              color: T.textDim, fontSize: 11, fontWeight: 900, cursor: "pointer",
              display: "inline-flex", alignItems: "center", justifyContent: "center"
            }}
          >
            {expanded ? "▲" : "▼"}
          </button>
        </div>
      </div>

      {expanded && (
        <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid " + T.borderSoft, display: "flex", flexDirection: "column", gap: 6, animation: "tabFadeUp 0.2s ease-out" }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {nextCase && (
              <button
                onClick={function() { props.onLaunchMission(nextCase); playBeep("tick"); }}
                style={{ flex: 1, minWidth: 140, minHeight: 36, padding: "6px 10px", borderRadius: 10, border: "1px solid rgba(56,189,248,0.38)", background: "rgba(56,189,248,0.12)", color: "#38bdf8", fontSize: 11, fontWeight: 800, cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}
              >
                🗂 Open Case: {nextCase.title}
              </button>
            )}
            <button
              onClick={props.onOpenSpotlight}
              style={{ flex: 1, minWidth: 120, minHeight: 36, padding: "6px 10px", borderRadius: 10, border: "1px solid rgba(0,230,118,0.32)", background: "rgba(0,230,118,0.1)", color: "#00e676", fontSize: 11, fontWeight: 800, cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}
            >
              ✨ {spotlight && spotlight.element ? ("Today: " + spotlight.element.s + " " + spotlight.element.name) : "Daily Spotlight"}
            </button>
          </div>
          {lastExp && (
            <div style={{ fontSize: 11, color: T.textDim, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span>Last session: <strong style={{ color: T.text }}>{lastExp.label || lastExp.tab}</strong></span>
              <button onClick={props.onResume} style={{ background: "transparent", border: "none", color: "#00e676", fontSize: 11, fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}>Continue →</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SettingsSheetModal(props) {
  var T = props.T;
  return (
    <div onClick={props.onClose} style={{ position: "fixed", inset: 0, zIndex: 9960, background: "rgba(5,8,17,0.74)", backdropFilter: "blur(6px)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={function(e) { e.stopPropagation(); }} style={{ width: "100%", maxWidth: 460, borderRadius: "20px 20px 0 0", padding: "16px 16px calc(20px + var(--safe-bottom))", background: T.isLight ? "#f8fafc" : "#0b1222", borderTop: "1.5px solid rgba(56,189,248,0.38)", boxShadow: "0 -12px 40px rgba(0,0,0,0.5)", animation: "tabFadeUp 0.22s ease-out" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <div style={{ fontSize: 15, fontWeight: 900, color: T.text }}>Lab Settings & Quick Actions</div>
          <button aria-label="Close" onClick={props.onClose} style={{ width: 32, height: 32, borderRadius: 999, border: "1px solid " + T.borderSoft, background: T.surfaceAlt, color: T.textDim, fontSize: 14, cursor: "pointer" }}>✕</button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
          <button onClick={props.onToggleTheme} style={{ minHeight: 44, padding: "8px 12px", borderRadius: 12, border: "1px solid " + T.borderSoft, background: T.surfaceAlt, color: T.text, fontSize: 12, fontWeight: 800, cursor: "pointer", fontFamily: "inherit", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <LabIcon name={T.isLight ? "moon" : "sun"} size={15} color={T.isLight ? "#475569" : "#fbbf24"} />
            <span>{T.isLight ? "Dark Mode" : "Light Mode"}</span>
          </button>
          <button onClick={props.onToggleSound} style={{ minHeight: 44, padding: "8px 12px", borderRadius: 12, border: "1px solid " + (props.soundOn ? "rgba(0,230,118,0.4)" : T.borderSoft), background: props.soundOn ? "rgba(0,230,118,0.12)" : T.surfaceAlt, color: props.soundOn ? "#00e676" : T.textDim, fontSize: 12, fontWeight: 800, cursor: "pointer", fontFamily: "inherit", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <LabIcon name={props.soundOn ? "soundOn" : "soundOff"} size={15} color={props.soundOn ? "#00e676" : T.textDim} />
            <span>{props.soundOn ? "Sound ON" : "Sound OFF"}</span>
          </button>
          <button onClick={props.onTogglePPE} style={{ minHeight: 44, padding: "8px 12px", borderRadius: 12, border: "1px solid " + (props.ppeEnabled ? "rgba(0,230,118,0.4)" : "rgba(239,68,68,0.4)"), background: props.ppeEnabled ? "rgba(0,230,118,0.12)" : "rgba(239,68,68,0.12)", color: props.ppeEnabled ? "#00e676" : "#f87171", fontSize: 12, fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}>
            {props.ppeEnabled ? "🥽 PPE Shield ON" : "⚠️ PPE Shield OFF"}
          </button>
          <button onClick={function() { props.onClose(); props.onReplayTour(); }} style={{ minHeight: 44, padding: "8px 12px", borderRadius: 12, border: "1px solid rgba(56,189,248,0.45)", background: "rgba(56,189,248,0.12)", color: "#38bdf8", fontSize: 12, fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}>
            ? Replay Tour
          </button>
          <button onClick={function() { props.onClose(); props.onOpenID(); }} style={{ minHeight: 44, padding: "8px 12px", borderRadius: 12, border: "1px solid " + T.borderSoft, background: T.surfaceAlt, color: T.text, fontSize: 12, fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}>
            🪪 Scientist ID
          </button>
          <button onClick={function() { props.onClose(); props.onOpenMegaFX(); }} style={{ minHeight: 44, padding: "8px 12px", borderRadius: 12, border: "1px solid rgba(244,63,94,0.4)", background: "rgba(244,63,94,0.12)", color: "#fb7185", fontSize: 12, fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}>
            💥 Mega FX
          </button>
        </div>

        <button
          onClick={function() { props.onClose(); props.onOpenPro(); }}
          style={{ width: "100%", minHeight: 44, borderRadius: 12, border: "none", background: props.isPro ? "rgba(0,230,118,0.18)" : "linear-gradient(135deg,#fbbf24,#f59e0b)", color: props.isPro ? "#00e676" : "#04120a", fontSize: 13, fontWeight: 900, cursor: "pointer", fontFamily: "inherit" }}
        >
          {props.isPro ? "👑 Lab Craft PRO Active" : "👑 Upgrade to Lab Craft PRO (Ad-Free)"}
        </button>
        {isAdPrivacyOptionsRequired() && (
          <button
            onClick={function() { props.onClose(); window.Android.showPrivacyOptions(); }}
            style={{ width: "100%", minHeight: 44, marginTop: 8, borderRadius: 12, border: "1px solid " + T.borderSoft, background: T.surfaceAlt, color: T.text, fontSize: 12, fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}
          >
            Ad privacy choices
          </button>
        )}
      </div>
    </div>
  );
}

function LabCraft(props) {
  var theme = props.theme || "dark";
  var setTheme = props.setTheme || function(){};
  var T = themeStyles(theme);

  // Persistent storage loaders
  var [log, setLog] = useState(function() {
    try {
      var saved = localStorage.getItem("labcraft_v2_log");
      return saved ? JSON.parse(saved) : [];
    } catch(e) { return []; }
  });
  var [cDone, setCDone] = useState(function() {
    try {
      var saved = localStorage.getItem("labcraft_v2_cdone");
      var ids = saved ? JSON.parse(saved) : [];
      // Credit quests whose reaction is already in the discovery log
      CHALLENGES.forEach(function(ch) {
        if (log.indexOf(ch.target) !== -1 && ids.indexOf(ch.id) === -1) ids.push(ch.id);
      });
      return ids;
    } catch(e) { return []; }
  });
  var [timedBest, setTimedBest] = useState(function() {
    try {
      var saved = localStorage.getItem("labcraft_v2_timed_best");
      return saved ? parseInt(saved, 10) : null;
    } catch(e) { return null; }
  });
  var [soundOn, setSoundOn] = useState(function() {
    try {
      var saved = localStorage.getItem("labcraft_v2_sound");
      return saved !== null ? JSON.parse(saved) : true;
    } catch(e) { return true; }
  });

  // Ephemeral state
  var [bench, setBench] = useState([]);
  var [result, setResult] = useState(null);
  var [running, setRunning] = useState(false);
  var [done, setDone] = useState(false);
  var [filter, setFilter] = useState("All");
  var [heat, setHeat] = useState(false);
  var [tab, setTab] = useState(props.initialTab || "lab");
  useEffect(function() {
    if (props.initialTab) setTab(props.initialTab);
  }, [props.initialTab]);
  var [newAch, setNewAch] = useState(null);
  var [timedActive, setTimedActive] = useState(false);
  var [showMegaFX, setShowMegaFX] = useState(props.initialModal === "megafx");
  var showMegaFXRef = useRef(showMegaFX);
  var [showScientistID, setShowScientistID] = useState(props.initialModal === "scientistId");
  var showScientistIDRef = useRef(showScientistID);
  useEffect(function() { showScientistIDRef.current = showScientistID; }, [showScientistID]);
  useEffect(function() { showMegaFXRef.current = showMegaFX; }, [showMegaFX]);
  var [timedTime, setTimedTime] = useState(60);
  var [timedFound, setTimedFound] = useState([]);
  var [viewLogItem, setViewLogItem] = useState(null);
  var [logFilter, setLogFilter] = useState("all");
  var prevAchCount = useRef(0);

  // Phase 3: Unified Career, Campaign, PPE & Safety State
  var [career, setCareer] = useState(function() { return loadCareerState(); });
  var [activeMission, setActiveMission] = useState(null);
  var [missionHazardFlag, setMissionHazardFlag] = useState(false);
  var [calcInitialTool, setCalcInitialTool] = useState("flame");
  var [levelUpInfo, setLevelUpInfo] = useState(null);
  var [showSettings, setShowSettings] = useState(false);
  var showSettingsRef = useRef(false);
  useEffect(function() { showSettingsRef.current = showSettings; }, [showSettings]);
  var [lastExp, setLastExp] = useState(function() { return loadLastExperiment(); });
  var [tourActive, setTourActive] = useState(false);
  var [tourStep, setTourStep] = useState(0);
  var [tourWaitingRxn, setTourWaitingRxn] = useState(false);
  var [tourCompleteBadge, setTourCompleteBadge] = useState(false);
  var tourActiveRef = useRef(false);
  var tourStepRef = useRef(0);
  useEffect(function() { tourActiveRef.current = tourActive; }, [tourActive]);
  useEffect(function() { tourStepRef.current = tourStep; }, [tourStep]);

  // Auto-launch 5-step guided tour once for new users after splash/mount settles
  useEffect(function() {
    var completed = false;
    try { completed = localStorage.getItem(TOUR_STORAGE_KEY) === "true"; } catch (e) {}
    if (!completed && !props.initialModal) {
      var timer = setTimeout(function() {
        setTab("lab");
        setTourStep(0);
        setTourWaitingRxn(false);
        setTourCompleteBadge(false);
        setTourActive(true);
      }, 420);
      return function() { clearTimeout(timer); };
    }
  }, []);

  function startGuidedTour() {
    clearAll();
    setHeat(false);
    setTab("lab");
    setTourStep(0);
    setTourWaitingRxn(false);
    setTourCompleteBadge(false);
    setTourActive(true);
    if (soundOn) playBeep("tick");
  }

  function skipGuidedTour() {
    setTourActive(false);
    setTourWaitingRxn(false);
    setTourCompleteBadge(false);
    try { localStorage.setItem(TOUR_STORAGE_KEY, "true"); } catch (e) {}
    showToast("Tour skipped — tap ? anytime to replay!");
  }

  function finishGuidedTour() {
    setTourActive(false);
    setTourWaitingRxn(false);
    setTourCompleteBadge(false);
    try { localStorage.setItem(TOUR_STORAGE_KEY, "true"); } catch (e) {}
    showToast("Welcome to Lab Craft! Experiment freely.");
  }
  var [hazardOverlay, setHazardOverlay] = useState(null);
  var [shakeLab, setShakeLab] = useState(false);
  var [careerToast, setCareerToast] = useState(null);
  var careerToastTimer = useRef(null);
  var [realFound, setRealFound] = useState(function() {
    try {
      var s = localStorage.getItem("labcraft_reallab_found");
      return s ? JSON.parse(s) : [];
    } catch(e) { return []; }
  });

  useEffect(function() {
    saveCareerState(career);
  }, [career]);

  useEffect(function() {
    try {
      var todayKey = getTodayDateKey();
      var spot = getDailySpotlight();
      var spotDone = spot && spot.quest && cDone.indexOf(spot.quest.id) !== -1;
      var dayNum = typeof getChemleDayNumber === "function" ? getChemleDayNumber() : 0;
      var cg = JSON.parse(localStorage.getItem("labcraft_chemle_day_" + dayNum) || "[]");
      var dt = getDailyChemleElement(dayNum);
      var chemleDone = Array.isArray(cg) && dt && cg.some(function(g){ return g.n === dt.n; });
      var dc = career.dailyChecklist || {};
      var bonusDone = dc.date === todayKey && !!dc.dailyMissionDone;
      if (spotDone && chemleDone && bonusDone && !(career.awardedKeys && career.awardedKeys["daily_briefing:" + todayKey])) {
        awardXP(100, "daily_briefing:" + todayKey, "3/3 Daily Briefing Bonus!");
      }
    } catch(e){}
  }, [cDone, career.dailyChecklist]);

  function showCareerToast(msg) {
    setCareerToast(msg);
    if (careerToastTimer.current) clearTimeout(careerToastTimer.current);
    careerToastTimer.current = setTimeout(function() { setCareerToast(null); }, 3200);
  }

  function awardXP(amount, uniqueKey, reason) {
    if (!amount || amount <= 0) return;
    setCareer(function(current) {
      var prev = withDailyActivity(current);
      var awarded = prev.awardedKeys || {};
      if (uniqueKey && awarded[uniqueKey]) return prev;
      var oldRank = getRankForXP(prev.xp).current;
      var nextXp = (prev.xp || 0) + amount;
      var newRank = getRankForXP(nextXp).current;
      var nextAwarded = uniqueKey ? Object.assign({}, awarded, (function(){ var o={}; o[uniqueKey]=true; return o; })()) : awarded;
      if (newRank.level > oldRank.level) {
        setTimeout(function() {
          try { triggerConfettiBurst(); } catch(e){}
          if (soundOn) playBeep("achievement");
          triggerHaptic("achievement");
          setLevelUpInfo({ oldRank: oldRank, newRank: newRank, xp: nextXp });
        }, 250);
      } else if (reason) {
        showCareerToast("+" + amount + " XP • " + reason);
      }
      return Object.assign({}, prev, { xp: nextXp, awardedKeys: nextAwarded });
    });
  }

  function completeMission(missionId, stars) {
    var clamped = Math.max(1, Math.min(3, stars || 1));
    var xpMap = { 1: 40, 2: 70, 3: 100 };
    var targetXp = xpMap[clamped] || 40;
    setCareer(function(current) {
      var prev = withDailyActivity(current);
      var camp = Object.assign({}, prev.campaign || {});
      var prevRec = camp[missionId] || { stars: 0 };
      var prevXp = prevRec.stars ? (xpMap[prevRec.stars] || 0) : 0;
      var deltaXp = Math.max(0, targetXp - prevXp);
      camp[missionId] = { stars: Math.max(prevRec.stars || 0, clamped), completedAt: Date.now() };
      var oldRank = getRankForXP(prev.xp).current;
      var nextXp = (prev.xp || 0) + deltaXp;
      var newRank = getRankForXP(nextXp).current;
      if (newRank.level > oldRank.level) {
        setTimeout(function() {
          try { triggerConfettiBurst(); } catch(e){}
          if (soundOn) playBeep("achievement");
          setLevelUpInfo({ oldRank: oldRank, newRank: newRank, xp: nextXp });
        }, 350);
      } else {
        showCareerToast("🏆 Case Solved! " + "⭐".repeat(clamped) + (deltaXp > 0 ? (" (+" + deltaXp + " XP)") : ""));
      }
      return Object.assign({}, prev, { xp: nextXp, campaign: camp });
    });
    try { triggerConfettiBurst(); } catch(e){}
    if (soundOn) playBeep("achievement");
    triggerHaptic("achievement");
    setActiveMission(null);
  }

  function launchMission(m) {
    setActiveMission(m);
    setMissionHazardFlag(false);
    clearAll();
    if (m.targetTool) setCalcInitialTool(m.targetTool);
    setTab(m.targetTab || "lab");
  }

  function triggerHazardEvent(title, rule) {
    var cnt = incrementExplosionCounter();
    setMissionHazardFlag(true);
    setShakeLab(true);
    setTimeout(function() { setShakeLab(false); }, 550);
    if (soundOn) playBeep("explode");
    triggerHaptic("explode");
    setHazardOverlay({ title: title, rule: rule, ppeOn: !!career.ppeEnabled, explosionCount: cnt });
  }

  function togglePPE() {
    setCareer(function(prev) { return Object.assign({}, prev, { ppeEnabled: !prev.ppeEnabled }); });
    if (soundOn) playBeep("tick");
    triggerHaptic("tick");
  }

  function markDailyBonusDone() {
    var today = getTodayDateKey();
    setCareer(function(current) {
      var prev = withDailyActivity(current);
      var dc = Object.assign({ date: today, bonusDone: false, dailyMissionDone: false, streak: 0, lastCompletedDate: "" }, prev.dailyChecklist || {});
      if (dc.date !== today) {
        dc = { date: today, bonusDone: false, dailyMissionDone: false, streak: dc.streak || 0, lastCompletedDate: dc.lastCompletedDate || "" };
      }
      if (dc.dailyMissionDone) return prev;
      dc.dailyMissionDone = true;
      return Object.assign({}, prev, { dailyChecklist: dc });
    });
  }

  // Auto-save effects
  useEffect(function() {
    try { localStorage.setItem("labcraft_v2_log", JSON.stringify(log)); } catch(e){}
  }, [log]);
  useEffect(function() {
    try { localStorage.setItem("labcraft_v2_cdone", JSON.stringify(cDone)); } catch(e){}
  }, [cDone]);
  useEffect(function() {
    try { if (timedBest !== null) localStorage.setItem("labcraft_v2_timed_best", String(timedBest)); } catch(e){}
  }, [timedBest]);
  useEffect(function() {
    window._labSoundOn = soundOn;
    if (!soundOn) LabAmbientAudio.stopAll();
    try { localStorage.setItem("labcraft_v2_sound", JSON.stringify(soundOn)); } catch(e){}
  }, [soundOn]);

  var { particles, emit } = useParticles();
  var reaction = findReaction(bench, heat);
  var potentialReaction = findPotentialReaction(bench);
  var filtered = filter === "All" ? ITEMS : ITEMS.filter(function(i){return i.tag===filter});

  // Back handler refs
  var tabRef = useRef(tab);
  var benchRef = useRef(bench);
  var resultRef = useRef(result);
  var viewLogItemRef = useRef(viewLogItem);
  useEffect(function() { tabRef.current = tab; }, [tab]);
  useEffect(function() { benchRef.current = bench; }, [bench]);
  useEffect(function() { resultRef.current = result; }, [result]);
  useEffect(function() { viewLogItemRef.current = viewLogItem; }, [viewLogItem]);

  var NAV_GROUPS = [
    { id: "lab", label: "Lab", icon: "flask", defaultTab: "lab", tabs: ["lab", "reallab", "lab_titration", "lab_flame"] },
    { id: "table", label: "Table", icon: "periodic", defaultTab: "periodic", tabs: ["periodic"] },
    { id: "practice", label: "Practice", icon: "tools", defaultTab: "balancer", tabs: ["balancer", "quiz", "calc", "mole"] },
    { id: "games", label: "Games", icon: "chemle", defaultTab: "chemle", tabs: ["chemle", "challenge"] },
    { id: "codex", label: "Codex", icon: "book", defaultTab: "log", tabs: ["log", "badges", "stats"] }
  ];

  function getGroupForTab(t) {
    for (var i = 0; i < NAV_GROUPS.length; i++) {
      if (NAV_GROUPS[i].tabs.indexOf(t) !== -1) return NAV_GROUPS[i];
    }
    return NAV_GROUPS[0];
  }

  function getTabLabel(t) {
    var map = {
      lab: "Mixing Bench",
      reallab: "3D Real Lab",
      lab_titration: "Titration Lab",
      lab_flame: "Flame Test",
      periodic: "Periodic Table",
      balancer: "Equation Balancer",
      quiz: "Chemistry Quiz",
      calc: "Calc & Tools",
      mole: "Mole Hub",
      chemle: "Chemle",
      challenge: "Case Files",
      log: "Discovery Codex",
      badges: "Badges",
      stats: "Stats & Profile"
    };
    return map[t] || t;
  }

  useEffect(function() {
    if (tab && !tourActiveRef.current) {
      var saved = saveLastExperiment({ tab: tab, label: getTabLabel(tab) });
      if (saved) setLastExp(saved);
    }
    try { window.scrollTo(0, 0); } catch (e) {}
  }, [tab]);

  function resumeLastExperiment() {
    var le = loadLastExperiment();
    if (!le) return;
    if (Array.isArray(le.benchIds) && le.benchIds.length > 0 && (le.tab === "lab" || !le.tab)) {
      var restored = le.benchIds.map(function(id) { return ITEMS.find(function(x) { return x.id === id; }); }).filter(Boolean);
      if (restored.length) {
        setBench(restored.slice(0, 2));
        setResult(null); setDone(false);
      }
    }
    setTab(le.tab || "lab");
    if (soundOn) playBeep("tick");
    showToast("Resumed: " + (le.label || getTabLabel(le.tab || "lab")));
  }

  useEffect(function() {
    return window.pushBackHandler(function() {
      if (showSettingsRef.current) { setShowSettings(false); return true; }
      if (viewLogItemRef.current) { setViewLogItem(null); return true; }
      if (showScientistIDRef.current) { setShowScientistID(false); return true; }
      if (showMegaFXRef.current) { setShowMegaFX(false); return true; }
      var curTab = tabRef.current;
      var grp = getGroupForTab(curTab);
      if (curTab !== grp.defaultTab) { setTab(grp.defaultTab); return true; }
      if (curTab !== "lab") { setTab("lab"); return true; }
      if (resultRef.current) { clearAll(); return true; }
      if (benchRef.current.length > 0) { clearAll(); return true; }
      return false;
    });
  }, []);

  var totalScore = log.reduce(function(sum, key) {
    var r = RXN.find(function(x){return x.r.slice().sort().join("+")===key});
    return sum + (r ? r.score : 0);
  }, 0);

  var earnedAch = useMemo(function() {
    return ACHIEVEMENTS.filter(function(a){return a.check(log)});
  }, [log]);

  useEffect(function() {
    if (earnedAch.length > prevAchCount.current && prevAchCount.current > 0) {
      var newest = earnedAch[earnedAch.length - 1];
      setNewAch(newest);
      if (soundOn) playBeep("achievement");
      setTimeout(function(){setNewAch(null)}, 3000);
    }
    prevAchCount.current = earnedAch.length;
  }, [earnedAch.length, soundOn]);

  useEffect(function() {
    if (!timedActive) return;
    if (timedTime <= 0) {
      setTimedActive(false);
      if (!timedBest || timedFound.length > timedBest) setTimedBest(timedFound.length);
      maybeShowInterstitial(true);
      return;
    }
    var t = setTimeout(function(){setTimedTime(function(v){return v-1})}, 1000);
    return function(){clearTimeout(t)};
  }, [timedActive, timedTime]);

  var hints = bench.length === 1 ? RXN.filter(function(r){return r.r.indexOf(bench[0].id)!==-1}).map(function(r){return r.r[0]===bench[0].id?r.r[1]:r.r[0]}) : [];

  // replaceLast: swap out the second chemical when the bench is already full
  function addItem(item, replaceLast) {
    if ((bench.length >= 2 && !replaceLast) || bench.find(function(b){return b.id===item.id})) return;
    var nextBench = bench.slice(0, 1).concat(item);
    runIdRef.current++;
    setRunning(false);
    setBench(nextBench);
    setResult(null); setDone(false);
    if (soundOn) playBeep("tick");
    if (!tourActiveRef.current) {
      var saved = saveLastExperiment({ tab: "lab", label: "Bench: " + nextBench.map(function(b){return b.name;}).join(" + "), benchIds: nextBench.map(function(b){return b.id;}) });
      if (saved) setLastExp(saved);
    }
    if (tourActiveRef.current) {
      if (tourStepRef.current === 1 && item.id === "kmno4") {
        setTimeout(function() { setTourStep(2); }, 180);
      } else if (tourStepRef.current === 2 && item.id === "luminol") {
        setTimeout(function() { setTourStep(3); }, 180);
      }
    }
  }

  function removeItem(id) {
    runIdRef.current++;
    setBench(function(p){return p.filter(function(b){return b.id!==id})});
    setResult(null); setDone(false); setRunning(false); setTourWaitingRxn(false);
  }

  // Bumped whenever the bench changes, so a reaction still running is dropped instead of landing later
  var runIdRef = useRef(0);
  function clearAll() {
    runIdRef.current++;
    setBench([]); setResult(null); setDone(false); setRunning(false); setTourWaitingRxn(false);
  }

  function runExperiment() {
    if (running) return;
    if (bench.length === 0 && heat) {
      triggerHazardEvent("🔥 Empty Vessel Overheating!", "Never heat an empty glass beaker on a roaring Bunsen burner—thermal shock can shatter borosilicate glass.");
      return;
    }
    if (!reaction) return;
    var rxn = reaction;
    // Check alkali metal + active burner thermal runaway
    var hasAlkali = rxn.r.indexOf("na") !== -1 || rxn.r.indexOf("k") !== -1;
    if (hasAlkali && heat && !career.ppeEnabled) {
      triggerHazardEvent("💥 Alkali Metal Thermal Runaway!", "Alkali metals (Na/K) react violently with water/acid—never apply external burner heat or mix without PPE!");
      return;
    }
    setRunning(true); setResult(null); setDone(false);
    var boom = rxn.anim === "explode";
    var isFoam = rxn.anim === "elephant_foam";
    var isGlow = rxn.anim === "luminol_glow";
    if (soundOn) {
      var snd = "fizz";
      if (isFoam) snd = "foam";
      else if (isGlow) snd = "glow";
      else if (boom && rxn.type === "combustion") snd = "whoosh";
      else if (boom) snd = "explode";
      else if (rxn.type === "precipitation") snd = "plop";
      else if (rxn.type === "combustion") snd = "whoosh";
      playBeep(snd);
      if (boom || isFoam) setTimeout(function(){ playBeep("fizz"); }, 120);
    }
    if (isFoam) {
      emit(rxn.color, "elephant_foam", 40);
      setTimeout(function(){ emit("#ffffff", "elephant_foam", 30); }, 200);
      setTimeout(function(){ emit(rxn.color, "elephant_foam", 35); }, 500);
      triggerHaptic("explode");
    } else if (isGlow) {
      emit("#00e5ff", "luminol_glow", 25);
      setTimeout(function(){ emit("#80d8ff", "luminol_glow", 20); }, 300);
      triggerHaptic("react");
    } else {
      emit(rxn.color, rxn.anim, boom ? 30 : 15);
      if (boom) {
        setTimeout(function(){emit("#ff6600","explode",12)}, 350);
        setTimeout(function(){emit("#ffcc00","explode",10)}, 650);
      }
    }
    var runId = ++runIdRef.current;
    setTimeout(function() {
      if (runId !== runIdRef.current) return;
      setRunning(false); setDone(true); setResult(rxn);
      var key = rxn.r.slice().sort().join("+");
      setLog(function(prev){return prev.indexOf(key)!==-1?prev:prev.concat(key)});
      var mc = CHALLENGES.filter(function(ch){return ch.target===key}).map(function(ch){return ch.id});
      if (mc.length) setCDone(function(prev){var n=prev.slice();mc.forEach(function(id){if(n.indexOf(id)===-1)n.push(id)});return n});
      if (timedActive) setTimedFound(function(prev){return prev.indexOf(key)!==-1?prev:prev.concat(key)});

      // Phase 3: Unified XP + Safety Bonus + Chapter 1 Campaign Completion
      var isHazardRxn = rxn.type === "violent" || rxn.anim === "explode" || (rxn.safety || "").toLowerCase().indexOf("corrosive") !== -1;
      // The key limits XP to the first discovery; repeats still count for the daily streak
      awardXP(40, "rxn:" + key, "Discovered " + rxn.name);
      if (isHazardRxn && career.ppeEnabled) {
        awardXP(15, "ppe_rxn:" + key, "Safety First PPE Bonus");
      }
      if (activeMission && activeMission.targetTab === "lab" && activeMission.rxnKey === key) {
        var constraintMet = true;
        if (activeMission.constraintType === "no_heat" && heat) constraintMet = false;
        if (activeMission.constraintType === "require_ppe" && !career.ppeEnabled) constraintMet = false;
        var stars = (constraintMet && !missionHazardFlag) ? 3 : (constraintMet || !missionHazardFlag) ? 2 : 1;
        completeMission(activeMission.id, stars);
      }
      if (tourActiveRef.current && tourStepRef.current === 3) {
        setTourWaitingRxn(false);
        try { triggerConfettiBurst(); } catch (e) {}
        awardXP(50, "tour_first_reaction", "First Reaction Discovered!");
        showCareerToast("🎉 First Reaction Discovered! +50 XP");
        if (soundOn) playBeep("achievement");
        triggerHaptic("achievement");
        setTimeout(function() { setTourStep(4); }, 350);
      } else if (!timedActive) {
        maybeShowInterstitial(false);
      }
    }, 2200);
    if (tourActiveRef.current && tourStepRef.current === 3) {
      setTourWaitingRxn(true);
    }
  }

  function startTimed() { preloadInterstitial(); setTimedActive(true); setTimedTime(60); setTimedFound([]); clearAll(); }

  function resetProgress() {
    if (window.confirm("Are you sure you want to reset all progress? This clears 2D and 3D Lab discoveries, XP, quests and Chemle stats.")) {
      setLog([]);
      setCDone([]);
      setTimedBest(null);
      localStorage.removeItem("labcraft_v2_log");
      localStorage.removeItem("labcraft_v2_cdone");
      localStorage.removeItem("labcraft_v2_timed_best");
      setRealFound([]);
      setActiveMission(null);
      localStorage.removeItem("labcraft_reallab_found");
      localStorage.removeItem("labcraft_chemle_stats");
      localStorage.removeItem("labcraft_explosions_count");
      Object.keys(localStorage).forEach(function(k) {
        if (k.indexOf("labcraft_chemle_day_") === 0) localStorage.removeItem(k);
      });
      localStorage.removeItem(CAREER_STORAGE_KEY);
      setCareer(loadCareerState());
      playBeep("tick");
    }
  }

  var rankInfo = getRankForXP(career.xp);
  var rxnCount = function(id){return RXN.filter(function(r){return r.r.indexOf(id)!==-1}).length};
  var [toastMsg, setToastMsg] = useState(null);
  var [eqCopied, setEqCopied] = useState(false);
  var toastTimerRef = useRef(null);
  function showToast(msg) {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(function(){ setToastMsg(null); }, 2200);
  }
  function copyEquation(eqText) {
    try {
      if (navigator && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(eqText);
      } else {
        var ta = document.createElement("textarea");
        ta.value = eqText;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
    } catch(e) {}
    setEqCopied(true);
    setTimeout(function(){ setEqCopied(false); }, 1800);
    if (soundOn) playBeep("tick");
    triggerHaptic("tick");
    showToast("Equation copied!");
  }
  var B = function(p) {
    return {padding:p||"6px",borderRadius:10,fontSize:12,fontFamily:"inherit",cursor:"pointer",border:"1px solid "+T.border,display:"inline-flex",alignItems:"center",justifyContent:"center",minWidth:32,height:32};
  };

  return (
    <div className={shakeLab ? "hazard-shake" : ""} style={{ minHeight:"100vh",background:T.bg,fontFamily:T.fontSans,color:T.text,paddingBottom:82 }}>
      {toastMsg && (
        <div data-dark="1" style={{
          position:"fixed", bottom:82, left:"50%", transform:"translateX(-50%)", zIndex:10060,
          background:"rgba(15,23,42,0.94)", color:"#eef2ff",
          border:"1px solid rgba(0,230,118,0.45)",
          borderRadius:999, padding:"8px 16px", fontSize:12, fontWeight:700,
          display:"flex", alignItems:"center", gap:7,
          boxShadow:"0 10px 28px rgba(0,0,0,0.45)", backdropFilter:"blur(14px)",
          animation:"toastPop 0.25s cubic-bezier(0.22,1,0.36,1)", whiteSpace:"nowrap"
        }}>
          <LabIcon name="check" size={14} color="#00e676" />
          <span>{toastMsg}</span>
        </div>
      )}
      {careerToast && (
        <div data-dark="1" style={{ position:"fixed",top:58,left:"50%",transform:"translateX(-50%)",zIndex:9970,background:"rgba(6,12,24,0.94)",border:"1.5px solid #00e676",borderRadius:99,padding:"7px 16px",fontSize:12,fontWeight:900,color:"#00e676",boxShadow:"0 6px 24px rgba(0,230,118,0.3)",whiteSpace:"nowrap",animation:"toastPop 0.25s ease-out" }}>
          {careerToast}
        </div>
      )}
      {newAch && <div style={{ position:"fixed",top:60,left:"50%",transform:"translateX(-50%)",zIndex:200,background:"linear-gradient(135deg,rgba(255,215,0,.18),rgba(255,215,0,.06))",border:"1px solid rgba(255,215,0,.4)",borderRadius:14,padding:"10px 20px",display:"flex",alignItems:"center",gap:10,animation:"slideDown .4s ease-out",backdropFilter:"blur(12px)" }}>
        <span style={{ fontSize:28 }}>{newAch.icon}</span>
        <div><div style={{ fontSize:14,fontWeight:800,color:"#ffd700" }}>Achievement Unlocked!</div><div style={{ fontSize:13,color:T.text }}>{newAch.title}</div></div>
      </div>}

      {/* ── UNIFIED COMPACT TOP HEADER BAR ── */}
      <header style={{ display:"flex",alignItems:"center",justifyContent:"space-between",gap:6,padding:"9px 12px",borderBottom:"1px solid "+T.headerBorder,background:T.headerBg,position:"sticky",top:0,zIndex:45,backdropFilter:"blur(18px)" }}>
        <div style={{ display:"flex",alignItems:"center",gap:8,minWidth:0,flex:1 }}>
          <div style={{ width:32,height:32,borderRadius:10,background:"rgba(0,230,118,0.12)",border:"1px solid rgba(0,230,118,0.34)",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0 }}>
            <LabIcon name="flask" size={17} color="#00e676" glow="rgba(0,230,118,0.4)" />
          </div>
          <div style={{ minWidth:0 }}>
            <h1 style={{ fontSize:14.5,fontWeight:900,letterSpacing:"-0.02em",margin:0,background:"linear-gradient(90deg,#00e676,#38bdf8)",WebkitBackgroundClip:"text",WebkitTextFillColor:"transparent",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis" }}>Lab Craft</h1>
            <div style={{ display:"flex",alignItems:"center",gap:5,marginTop:1 }}>
              <span className="font-mono tabular-nums" style={{ fontSize:11,fontWeight:800,color:"#fbbf24",background:"rgba(251,191,36,0.14)",border:"1px solid rgba(251,191,36,0.32)",padding:"0px 5px",borderRadius:999,whiteSpace:"nowrap" }}>🔥 {getEffectiveStreak(career)}</span>
              <span className="font-mono tabular-nums" style={{ fontSize:11,fontWeight:700,color:"#38bdf8",background:"rgba(56,189,248,0.12)",padding:"0px 6px",borderRadius:999,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis" }}>Lv.{rankInfo.current.level} • {career.xp} XP</span>
            </div>
          </div>
        </div>
        <div style={{ display:"flex",gap:5,flexShrink:0,alignItems:"center" }}>
          <button
            onClick={startGuidedTour}
            title="Replay Guided Tour"
            aria-label="Replay Guided Tour"
            style={{ ...B(),width:34,height:34,color:"#38bdf8",background:"rgba(56,189,248,0.12)",borderColor:"rgba(56,189,248,0.38)",fontSize:14,fontWeight:900 }}
          >
            ?
          </button>
          <button
            onClick={function(){ if (props.onOpenPro) props.onOpenPro(); playBeep("tick"); }}
            title="Lab Craft PRO"
            aria-label="Lab Craft PRO"
            style={{ ...B(),width:34,height:34,color:props.isPro?"#00e676":"#fbbf24",background:props.isPro?"rgba(0,230,118,.14)":"rgba(251,191,36,.12)",borderColor:props.isPro?"rgba(0,230,118,.45)":"rgba(251,191,36,.45)" }}
          >
            <LabIcon name="crown" size={16} color={props.isPro?"#00e676":"#fbbf24"} />
          </button>
          <button
            onClick={function(){ setShowSettings(true); playBeep("tick"); }}
            title="Settings"
            aria-label="Settings"
            style={{ ...B(),width:34,height:34,color:T.text,background:T.pillBg,fontSize:14 }}
          >
            ⚙
          </button>
        </div>
      </header>

      {timedActive && <div style={{ background:"linear-gradient(90deg,rgba(255,23,68,.12),rgba(255,215,0,.12))",borderBottom:"1px solid rgba(255,215,0,.22)",padding:"7px 14px",display:"flex",alignItems:"center",justifyContent:"space-between" }}>
        <div className="font-mono tabular-nums" style={{ fontSize:12,fontWeight:800,color:"#fbbf24" }}>⏱ TIMED: {timedTime}s • {timedFound.length} found</div>
        <button onClick={function(){setTimedActive(false);if(!timedBest||timedFound.length>timedBest)setTimedBest(timedFound.length)}} style={{ ...B("4px 10px"),width:"auto",height:"auto",color:"#f87171",borderColor:"rgba(239,68,68,.35)",background:"rgba(239,68,68,.12)",fontSize:11,fontWeight:800 }}>Stop</button>
      </div>}

      {/* ── CONTEXTUAL SUB-TAB BAR (PER PRIMARY DOCK GROUP) ── */}
      {(function() {
        var curGrp = getGroupForTab(tab);
        var subItems = null;
        if (curGrp.id === "lab") {
          subItems = [
            ["lab", "Mixing Bench", "flask"],
            ["reallab", "3D Real Lab", "reallab"],
            ["lab_titration", "Titration", "tools"],
            ["lab_flame", "Flame Test", "quests"]
          ];
        } else if (curGrp.id === "practice") {
          subItems = [
            ["balancer", "Balancer", "tools"],
            ["quiz", "Quiz", "quiz"],
            ["calc", "Calc & Tools", "stats"],
            ["mole", "Mole Hub", "mole"]
          ];
        } else if (curGrp.id === "games") {
          subItems = [
            ["chemle", "Chemle", "chemle"],
            ["challenge", "Case Files", "quests"]
          ];
        } else if (curGrp.id === "codex") {
          subItems = [
            ["log", "Codex " + log.length, "book"],
            ["badges", "Badges " + earnedAch.length, "badges"],
            ["stats", "Stats", "stats"]
          ];
        }
        if (!subItems) return null;
        return (
          <div className="no-scrollbar" style={{ display:"flex",gap:6,padding:"7px 12px",borderBottom:"1px solid "+T.headerBorder,overflowX:"auto",background:T.isLight?"rgba(255,255,255,0.5)":"rgba(5,8,17,0.55)" }}>
            {subItems.map(function(item) {
              var active = tab === item[0];
              return (
                <button
                  key={item[0]}
                  onClick={function(){ setTab(item[0]); if (soundOn) playBeep("tick"); }}
                  style={{
                    flexShrink:0, minHeight:34, padding:"6px 12px", borderRadius:999,
                    fontSize:11.5, fontWeight:active?800:600, fontFamily:"inherit", cursor:"pointer",
                    display:"inline-flex", alignItems:"center", gap:5, whiteSpace:"nowrap",
                    border: active ? "1px solid rgba(0,230,118,0.5)" : ("1px solid " + T.borderSoft),
                    background: active ? "linear-gradient(135deg, rgba(0,230,118,0.18), rgba(56,189,248,0.14))" : T.pillBg,
                    color: active ? "#00e676" : T.textDim,
                    boxShadow: active ? "0 0 12px rgba(0,230,118,0.18)" : "none"
                  }}
                >
                  <LabIcon name={item[2]} size={13} color={active?"#00e676":T.textDim} />
                  <span>{item[1]}</span>
                </button>
              );
            })}
            {curGrp.id === "games" && (
              <button
                onClick={function(){ startTimed(); setTab("lab"); }}
                style={{
                  flexShrink:0, minHeight:34, padding:"6px 12px", borderRadius:999,
                  fontSize:11.5, fontWeight:800, fontFamily:"inherit", cursor:"pointer",
                  display:"inline-flex", alignItems:"center", gap:5, whiteSpace:"nowrap",
                  border:"1px solid rgba(251,191,36,0.45)",
                  background:"rgba(251,191,36,0.12)", color:"#fbbf24"
                }}
              >
                <span>⏱</span>
                <span>60s Challenge</span>
              </button>
            )}
          </div>
        );
      })()}

      {activeMission && tab !== "challenge" && (
        <ActiveMissionHUD
          mission={activeMission}
          ppeEnabled={career.ppeEnabled}
          heatOn={heat}
          T={T}
          onExit={function(){ setActiveMission(null); }}
        />
      )}

      {tab === "reallab" && (
        <div className="lc-tab-panel">
        <RealLabView
          T={T}
          soundOn={soundOn}
          ppeEnabled={career.ppeEnabled}
          togglePPE={togglePPE}
          awardXP={awardXP}
          activeMission={activeMission}
          completeMission={completeMission}
          triggerHazardEvent={triggerHazardEvent}
          markDailyBonusDone={markDailyBonusDone}
          onRealFoundChange={setRealFound}
        />
        </div>
      )}
      {tab === "lab_titration" && (
        <div className="lc-tab-panel" style={{ paddingBottom: 12 }}>
          <TitrationView T={T} awardXP={awardXP} activeMission={activeMission} completeMission={completeMission} markDailyBonusDone={markDailyBonusDone} />
        </div>
      )}
      {tab === "lab_flame" && (
        <div className="lc-tab-panel" style={{ paddingBottom: 12 }}>
          <FlameTestView T={T} awardXP={awardXP} activeMission={activeMission} completeMission={completeMission} markDailyBonusDone={markDailyBonusDone} />
        </div>
      )}
      {tab === "chemle" && <div className="lc-tab-panel"><ChemleView T={T} onOpenPeriodic={function(){setTab("periodic");}} awardXP={awardXP} /></div>}
      {tab === "periodic" && <div className="lc-tab-panel"><PTView T={T}/></div>}
      {tab === "mole" && <div className="lc-tab-panel"><MoleHubView T={T}/></div>}
      {tab === "balancer" && <div className="lc-tab-panel"><EquationBalancerView T={T}/></div>}
      {tab === "calc" && (
        <div className="lc-tab-panel">
        <CalcAndToolsView
          T={T}
          initialTool={calcInitialTool}
          awardXP={awardXP}
          activeMission={activeMission}
          completeMission={completeMission}
          markDailyBonusDone={markDailyBonusDone}
        />
        </div>
      )}
      {tab === "quiz" && <div className="lc-tab-panel"><QuizView T={T} awardXP={awardXP} markDailyBonusDone={markDailyBonusDone} /></div>}

      {tab === "lab" && <div className="lc-tab-panel">
        <SmartStreakHeroCard
          T={T}
          career={career}
          lastExp={lastExp}
          onResume={resumeLastExperiment}
          onLaunchMission={launchMission}
          onOpenSpotlight={function(){ setTab("periodic"); }}
        />
        <HeroReactionChamber
          hideTopBar={true}
          showToast={showToast}
          bench={bench}
          removeItem={removeItem}
          addItem={addItem}
          clearAll={clearAll}
          reaction={reaction}
          potentialReaction={potentialReaction}
          running={running}
          done={done}
          result={result}
          heat={heat}
          setHeat={setHeat}
          runExperiment={runExperiment}
          T={T}
          setShowScientistID={setShowScientistID}
          setShowMegaFX={setShowMegaFX}
          startTimed={startTimed}
          timedActive={timedActive}
          setTab={setTab}
          isPro={props.isPro}
          onOpenPro={props.onOpenPro}
          career={career}
          ppeEnabled={career.ppeEnabled}
          togglePPE={togglePPE}
        />

        {result && <div style={{ margin:"10px 14px 4px",background:T.glassBg,border:"1px solid "+T.glassBorder,borderRadius:18,padding:14,boxShadow:T.cardShadow,backdropFilter:"blur(16px)",animation:"fadeUp .35s cubic-bezier(0.22,1,0.36,1)" }}>
          <div style={{ display:"flex",alignItems:"center",gap:12,marginBottom:12 }}>
            <div className="font-mono tabular-nums" style={{ width:46,height:46,borderRadius:"50%",background:"linear-gradient(135deg,#00e676,#0ea5e9)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",flexShrink:0,boxShadow:"0 0 18px rgba(0,230,118,0.38)" }}>
              <span style={{ fontSize:17,fontWeight:900,color:"#04120a",lineHeight:1 }}>{result.score}</span>
              <span style={{ fontSize:11,fontWeight:800,color:"#04120a",opacity:0.8 }}>PTS</span>
            </div>
            <div style={{ minWidth:0,flex:1 }}>
              <h2 style={{ fontSize:16,fontWeight:800,letterSpacing:"-0.01em",margin:0,color:T.text }}>{result.name}</h2>
              <div style={{ display:"inline-block",fontSize:11,padding:"2px 8px",borderRadius:999,marginTop:4,background:result.color+"1c",color:result.color,border:"1px solid "+result.color+"44",fontWeight:700,textTransform:"uppercase",letterSpacing:"0.04em" }}>{result.type.replace("_"," ")}</div>
            </div>
          </div>

          <div style={{ background:"rgba(0,230,118,.07)",border:"1px solid rgba(0,230,118,.22)",borderRadius:12,padding:"10px 12px",marginBottom:10 }}>
            <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:4 }}>
              <span style={{ fontSize:11,color:"#00e676",fontWeight:800,letterSpacing:"0.08em" }}>CHEMICAL EQUATION</span>
              <button
                onClick={function(){ copyEquation(result.eq); }}
                style={{
                  display:"inline-flex",alignItems:"center",gap:4,
                  padding:"3px 8px",borderRadius:999,fontSize:11,fontWeight:700,
                  cursor:"pointer",fontFamily:"inherit",
                  background:eqCopied?"rgba(0,230,118,0.22)":"rgba(255,255,255,0.08)",
                  border:"1px solid "+(eqCopied?"#00e676":"rgba(0,230,118,0.3)"),
                  color:eqCopied?"#00e676":T.text
                }}
              >
                <LabIcon name={eqCopied?"check":"copy"} size={11} color={eqCopied?"#00e676":T.text} />
                <span>{eqCopied?"Copied":"Copy"}</span>
              </button>
            </div>
            <div className="font-mono" style={{ fontSize:14,fontWeight:700,color:T.isLight?"#166534":"#a7f3d0",wordBreak:"break-word",lineHeight:1.4 }}>{result.eq}</div>
          </div>

          {(function() {
            var prods = parseProducts(result.eq);
            if (!prods.length) return null;
            return (
              <div style={{
                background:T.isLight?"radial-gradient(rgba(15,23,42,0.08) 1px, transparent 1px), rgba(255,255,255,0.6)":"radial-gradient(rgba(56,189,248,0.14) 1px, transparent 1px), rgba(5,8,17,0.55)",
                backgroundSize:"14px 14px",
                border:"1px solid "+T.borderSoft,borderRadius:12,padding:10,marginBottom:10
              }}>
                <div style={{ fontSize:11,color:"#38bdf8",fontWeight:800,letterSpacing:"0.08em",marginBottom:6 }}>MOLECULAR STRUCTURE</div>
                <div style={{ display:"flex",justifyContent:"center",gap:16,flexWrap:"wrap" }}>
                  {prods.slice(0,3).map(function(p,i) {
                    return <MoleculeView key={i} molKey={p} T={T}/>;
                  })}
                </div>
              </div>
            );
          })()}

          <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:10 }}>
            <div style={{ background:T.surfaceAlt,border:"1px solid "+T.borderSoft,borderRadius:10,padding:"8px 10px",textAlign:"center" }}>
              <div style={{ fontSize:16 }}>{result.temp==="exo"?"🔥":result.temp==="endo"?"❄️":"⚖️"}</div>
              <div style={{ fontSize:11,fontWeight:800,marginTop:2,color:result.temp==="exo"?"#fb923c":result.temp==="endo"?"#38bdf8":T.textDim }}>{result.temp==="exo"?"EXOTHERMIC":result.temp==="endo"?"ENDOTHERMIC":"NEUTRAL"}</div>
            </div>
            <div style={{ background:T.surfaceAlt,border:"1px solid "+T.borderSoft,borderRadius:10,padding:"8px 10px",textAlign:"center" }}>
              <div className="font-mono" style={{ fontSize:13,color:scol(result.speed),fontWeight:800 }}>{sdots(result.speed)}</div>
              <div style={{ fontSize:11,fontWeight:800,color:scol(result.speed),marginTop:2 }}>{result.speed.toUpperCase()}</div>
            </div>
          </div>

          {result.pH !== null && <div style={{ background:T.surfaceAlt,border:"1px solid "+T.borderSoft,borderRadius:10,padding:"9px 11px",marginBottom:10 }}>
            <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6 }}>
              <span style={{ fontSize:11,fontWeight:800,color:T.textDim,letterSpacing:"0.06em" }}>pH SPECTRUM</span>
              <span className="font-mono tabular-nums" style={{ fontSize:11,color:pHColor(result.pH),fontWeight:800 }}>pH {result.pH} • {pHLabel(result.pH)}</span>
            </div>
            <div style={{ height:8,borderRadius:999,background:"linear-gradient(90deg,#ff1744,#ff5722,#ffab00,#cddc39,#76ff03,#00e5ff,#2979ff,#7c4dff)",position:"relative" }}>
              <div style={{ position:"absolute",left:(result.pH/14*100)+"%",top:-3,transform:"translateX(-50%)",width:10,height:14,borderRadius:999,border:"2px solid #fff",background:pHColor(result.pH),boxShadow:"0 0 10px "+pHColor(result.pH) }} />
            </div>
          </div>}

          <div style={{ background:T.surfaceAlt,border:"1px solid "+T.borderSoft,borderRadius:10,padding:"9px 11px",marginBottom:8 }}>
            <div style={{ fontSize:11,fontWeight:800,color:"#38bdf8",letterSpacing:"0.06em" }}>WHAT HAPPENED?</div>
            <p style={{ fontSize:12.5,color:T.text,lineHeight:1.48,margin:"3px 0 0" }}>{result.explain}</p>
          </div>
          <div style={{ background:"rgba(251,191,36,.07)",border:"1px solid rgba(251,191,36,.22)",borderRadius:10,padding:"9px 11px",marginBottom:12 }}>
            <div style={{ fontSize:11,color:"#fbbf24",fontWeight:800,letterSpacing:"0.06em" }}>FUN FACT</div>
            <p style={{ fontSize:12.5,color:T.text,lineHeight:1.48,margin:"3px 0 0" }}>{result.fact}</p>
          </div>
          <div style={{ display:"flex",gap:8 }}>
            <button onClick={function(){shareReaction(result)}} style={{ flex:1,padding:"10px 12px",background:"linear-gradient(135deg,rgba(0,230,118,.22),rgba(14,165,233,.18))",border:"1px solid rgba(0,230,118,0.5)",borderRadius:12,color:"#00e676",fontSize:12,fontWeight:800,cursor:"pointer",fontFamily:"inherit",display:"inline-flex",alignItems:"center",justifyContent:"center",gap:6 }}>
              <LabIcon name="share" size={15} color="#00e676" />
              <span>Share Discovery</span>
            </button>
            <button onClick={clearAll} style={{ flex:1,padding:"10px 12px",background:T.pillBg,border:"1px solid "+T.border,borderRadius:12,color:T.text,fontSize:12,fontWeight:700,cursor:"pointer",fontFamily:"inherit",display:"inline-flex",alignItems:"center",justifyContent:"center",gap:6 }}>
              <LabIcon name="reset" size={14} color={T.textDim} />
              <span>Try Another</span>
            </button>
          </div>
        </div>}
      </div>}

      {tab === "log" && (
        <DiscoveryCodexView
          T={T}
          log={log}
          realFound={realFound}
          onTestInLab={function(targetTab){ setTab(targetTab); }}
        />
      )}

      {tab === "challenge" && (
        <CampaignCaseFilesView
          T={T}
          career={career}
          onLaunchMission={launchMission}
        />
      )}

      {tab === "badges" && <div style={{ padding:14 }}>
        <div style={{ textAlign:"center",marginBottom:10 }}>
          <div style={{ fontSize:22,fontWeight:900,color: T.isLight ? "#b45309" : "#ffd700" }}>{earnedAch.length}<span style={{ fontSize:14,color:T.textMute }}>/{ACHIEVEMENTS.length}</span></div>
          <p style={{ fontSize:11,color:T.textDim,marginTop:2 }}>Unlock badges by making discoveries and mastering chemistry.</p>
        </div>
        {ACHIEVEMENTS.map(function(a) {
          var earned = a.check(log);
          return <div key={a.id} style={{ display:"flex",alignItems:"center",gap:10,padding:"9px 12px",marginBottom:4,background:earned?"rgba(255,215,0,.06)":T.surfaceAlt,border:"1px solid "+(earned?"rgba(255,215,0,.2)":T.borderSoft),borderRadius:8,opacity:earned?1:0.4 }}>
            <span style={{ fontSize:24 }}>{earned?a.icon:"🔒"}</span>
            <div><div style={{ fontSize:13,fontWeight:700,color:earned?(T.isLight?"#b45309":"#ffd700"):T.textDim }}>{a.title}</div><div style={{ fontSize:11,color:T.textDim }}>{a.desc}</div></div>
          </div>;
        })}
      </div>}

      {tab === "stats" && <div style={{ padding:14 }}>
        <div style={{ fontSize:16,color: T.isLight ? "#b45309" : "#ffd700",fontWeight:800,marginBottom:10,textAlign:"center" }}>YOUR LABORATORY STATS</div>
        <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:6,marginBottom:14 }}>
          <div style={{ background:"rgba(0,230,118,.06)",border:"1px solid rgba(0,230,118,.15)",borderRadius:10,padding:12,textAlign:"center" }}>
            <div style={{ fontSize:24,fontWeight:900,color:"#00e676" }}>{totalScore}</div>
            <div style={{ fontSize:11,color:T.textDim }}>SCORE</div>
          </div>
          <div style={{ background:"rgba(64,196,255,.06)",border:"1px solid rgba(64,196,255,.15)",borderRadius:10,padding:12,textAlign:"center" }}>
            <div style={{ fontSize:24,fontWeight:900,color:"#40c4ff" }}>{log.length}</div>
            <div style={{ fontSize:11,color:T.textDim }}>REACTIONS</div>
          </div>
          <div style={{ background:"rgba(255,215,0,.06)",border:"1px solid rgba(255,215,0,.15)",borderRadius:10,padding:12,textAlign:"center" }}>
            <div style={{ fontSize:24,fontWeight:900,color: T.isLight ? "#b45309" : "#ffd700" }}>{earnedAch.length}</div>
            <div style={{ fontSize:11,color:T.textDim }}>BADGES</div>
          </div>
        </div>

        <div style={{ background:T.surfaceAlt,border:"1px solid "+T.borderSoft,borderRadius:10,padding:12,marginBottom:12 }}>
          <div style={{ fontSize:13,fontWeight:700,color: T.isLight ? "#b45309" : "#ffd700",marginBottom:4 }}>⏱️ 60-SECOND SPEED CHALLENGE</div>
          <div style={{ fontSize:12,color:T.text,marginBottom:8 }}>Find as many reactions as you can before the clock expires!</div>
          {timedBest !== null && <div style={{ fontSize:14,color:"#00e676",fontWeight:700,marginBottom:8 }}>Personal Best: {timedBest} reactions in 60s</div>}
          <div style={{ display:"flex",flexWrap:"wrap",gap:8,marginBottom:10 }}>
            <button
              onClick={function(){ setShowScientistID(true); playBeep("tick"); }}
              style={{
                padding:"6px 12px",borderRadius:14,fontSize:11,fontWeight:800,fontFamily:"inherit",cursor:"pointer",
                background:"linear-gradient(135deg,rgba(0,230,118,.2),rgba(0,229,255,.2))",
                border:"1px solid rgba(0,230,118,.5)",color:"#00e676"
              }}
            >
              🪪 Scientist ID
            </button>
            <button
              onClick={function(){ setShowMegaFX(true); playBeep("tick"); }}
              style={{
                padding:"6px 12px",borderRadius:14,fontSize:11,fontWeight:800,fontFamily:"inherit",cursor:"pointer",
                background:"linear-gradient(135deg,rgba(0,229,255,.2),rgba(255,64,129,.2))",
                border:"1.5px solid rgba(0,229,255,.5)",color:"#00e5ff",
                boxShadow:"0 2px 10px rgba(0,229,255,.25)",display:"flex",alignItems:"center",gap:4
              }}
            >
              <span>💥</span>
              <span>Mega FX Studio</span>
              <span style={{ fontSize:11,background:"#ff1744",color:"#fff",padding:"1px 4px",borderRadius:4,fontWeight:900 }}>VIRAL</span>
            </button>
          </div>
          {!timedActive && <button onClick={function(){startTimed();setTab("lab")}} style={{ width:"100%",padding:10,background:"linear-gradient(135deg,#ffd700,#ff9100)",border:"none",borderRadius:8,fontSize:14,fontWeight:800,color:"#000",cursor:"pointer",fontFamily:"inherit" }}>START 60s CHALLENGE</button>}
        </div>

        <div style={{ background:props.isPro?"rgba(0,230,118,.08)":"linear-gradient(135deg,rgba(255,215,0,.1),rgba(255,145,0,.08))",border:"1.5px solid "+(props.isPro?"rgba(0,230,118,.4)":"rgba(255,215,0,.45)"),borderRadius:10,padding:12,marginBottom:12 }}>
          <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",gap:8 }}>
            <div>
              <div style={{ fontSize:13,fontWeight:900,color:props.isPro?"#00e676":"#ffd700" }}>
                {props.isPro ? "👑 LAB CRAFT PRO ACTIVE" : "👑 UPGRADE TO LAB CRAFT PRO"}
              </div>
              <div style={{ fontSize:11,color:T.textDim,marginTop:2 }}>
                {props.isPro ? "Ad-free offline lab unlocked (" + (props.billingState && props.billingState.activePlan === "lifetime" ? "Lifetime Pass" : "Monthly PRO") + ")" : "100% Ad-Free Lab • " + ((props.billingState && props.billingState.monthlyPrice) || "₹199") + "/mo or " + ((props.billingState && props.billingState.lifetimePrice) || "₹999") + " Lifetime"}
              </div>
            </div>
            <button
              onClick={function(){ if (props.onOpenPro) props.onOpenPro(); playBeep("tick"); }}
              style={{ padding:"7px 12px",borderRadius:8,border:"none",background:props.isPro?"rgba(0,230,118,.2)":"linear-gradient(135deg,#ffd700,#ff9100)",color:props.isPro?"#00e676":"#000",fontSize:11,fontWeight:900,cursor:"pointer",fontFamily:"inherit",flexShrink:0 }}
            >
              {props.isPro ? "MANAGE" : "GO PRO"}
            </button>
          </div>
        </div>

        <div style={{ background:T.surfaceAlt,border:"1px solid "+T.borderSoft,borderRadius:10,padding:12,marginBottom:14 }}>
          <div style={{ fontSize:13,fontWeight:700,color:"#ef5350",marginBottom:4 }}>RESET LABORATORY DATA</div>
          <p style={{ fontSize:11,color:T.textDim,marginBottom:8 }}>Reset your discovered reactions and start afresh.</p>
          <button onClick={resetProgress} style={{ padding:"8px 14px",background:"rgba(255,80,80,.1)",border:"1px solid rgba(255,80,80,.3)",borderRadius:6,color:"#ef5350",fontSize:12,fontWeight:700,cursor:"pointer",fontFamily:"inherit" }}>RESET PROGRESS</button>
        </div>

        <div style={{ fontSize:12,fontWeight:700,color:T.textDim,marginBottom:6 }}>TOP DISCOVERIES</div>
        {RXN.filter(function(r){return log.indexOf(r.r.slice().sort().join("+"))!==-1}).sort(function(a,b){return b.score-a.score}).slice(0,8).map(function(r,i) {
          return <div key={i} style={{ display:"flex",alignItems:"center",gap:6,padding:"6px 8px",marginBottom:2,background:T.surfaceAlt,borderRadius:5 }}>
            <span style={{ fontSize:12,fontWeight:900,color:i===0?"#ffd700":i===1?T.text:T.textDim,width:16 }}>#{i+1}</span>
            <span style={{ flex:1,fontSize:11,color:T.text }}>{r.name}</span>
            <span style={{ fontSize:12,fontWeight:700,color:"#00e676" }}>{r.score}</span>
          </div>;
        })}
        {log.length === 0 && (
          <div style={{ textAlign:"center",padding:"20px 14px",borderRadius:12,background:T.surfaceAlt,border:"1px dashed "+T.borderSoft,display:"flex",flexDirection:"column",alignItems:"center",gap:8 }}>
            <span style={{ fontSize:28 }}>⚗️</span>
            <div style={{ fontSize:12,fontWeight:700,color:T.textDim }}>No reactions discovered yet.</div>
            <button onClick={function(){ setTab("lab"); playBeep("tick"); }} style={{ minHeight:36,padding:"6px 14px",borderRadius:999,border:"1px solid rgba(0,230,118,0.45)",background:"rgba(0,230,118,0.14)",color:"#00e676",fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit" }}>Go to Lab Bench</button>
          </div>
        )}
      </div>}

      {/* Discovered Reaction Modal */}
      {viewLogItem && <ReactionModal rxn={viewLogItem} T={T} onClose={function(){setViewLogItem(null)}} />}

      {/* Mega FX Studio Modal */}
      {showMegaFX && (
        <MegaFXStudioModal
          onClose={function(){setShowMegaFX(false);}}
          T={T}
        />
      )}

      {/* Mad Scientist ID Card Modal */}
      {showScientistID && (
        <MadScientistIDModal
          showToast={showToast}
          onClose={function(){setShowScientistID(false);}}
          unlockedReactions={log}
          career={career}
          T={T}
        />
      )}

      {/* Level-Up Celebration Modal */}
      {levelUpInfo && (
        <LevelUpModal
          levelUpInfo={levelUpInfo}
          T={T}
          onClose={function(){ setLevelUpInfo(null); }}
          onOpenID={function(){ setLevelUpInfo(null); setShowScientistID(true); }}
        />
      )}

      {/* Safety Hazard & Cracked Glass Debrief */}
      {hazardOverlay && (
        <HazardDebriefOverlay
          hazard={hazardOverlay}
          T={T}
          onClose={function(){ setHazardOverlay(null); }}
        />
      )}

      {/* ── SETTINGS SHEET MODAL ── */}
      {showSettings && (
        <SettingsSheetModal
          T={T}
          soundOn={soundOn}
          ppeEnabled={career.ppeEnabled}
          isPro={props.isPro}
          onClose={function(){ setShowSettings(false); }}
          onToggleTheme={function(){ var next = theme === "dark" ? "light" : "dark"; setTheme(next); playBeep("tick"); showToast(next === "light" ? "Light Mode" : "Dark Mode"); }}
          onToggleSound={function(){ var next = !soundOn; setSoundOn(next); if (next) playBeep("tick"); showToast(next ? "Sound ON" : "Sound OFF"); }}
          onTogglePPE={togglePPE}
          onReplayTour={startGuidedTour}
          onOpenID={function(){ setShowScientistID(true); }}
          onOpenMegaFX={function(){ setShowMegaFX(true); }}
          onOpenPro={function(){ if (props.onOpenPro) props.onOpenPro(); }}
        />
      )}

      {/* ── GAME-STYLE 5-STEP INTERACTIVE GUIDED TOUR ── */}
      <GuidedTourOverlay
        active={tourActive}
        stepIdx={tourStep}
        steps={GUIDED_TOUR_STEPS}
        waitingForReaction={tourWaitingRxn}
        showCompleteBadge={tourCompleteBadge}
        onNext={function(){ setTourStep(function(s){ return Math.min(GUIDED_TOUR_STEPS.length - 1, s + 1); }); playTick(); }}
        onBack={function(){ setTourStep(function(s){ return Math.max(0, s - 1); }); playTick(); }}
        onSkip={skipGuidedTour}
        onFinish={finishGuidedTour}
      />

      {/* ── PERSISTENT 5-TAB FROSTED BOTTOM NAVIGATION DOCK ── */}
      <nav style={{
        position: "fixed", bottom: 0, left: 0, width: "100%", zIndex: 100,
        display: "flex", justifyContent: "space-around", alignItems: "center",
        padding: "6px 6px calc(8px + var(--safe-bottom))",
        background: T.isLight ? "rgba(244,247,251,0.92)" : "rgba(5,8,17,0.9)",
        borderTop: T.isLight ? "1px solid rgba(15,23,42,0.1)" : "1px solid rgba(56,189,248,0.16)",
        backdropFilter: "blur(20px)",
        boxShadow: T.isLight ? "0 -6px 24px rgba(15,23,42,0.08)" : "0 -8px 28px rgba(0,0,0,0.78)"
      }}>
        {NAV_GROUPS.map(function(grp) {
          var isActive = getGroupForTab(tab).id === grp.id;
          var activeColor = T.isLight ? "#0284c7" : "#38bdf8";
          var inactiveColor = T.isLight ? "rgba(15,23,42,0.52)" : "rgba(226,232,240,0.52)";
          return (
            <button
              key={grp.id}
              data-tour-id={"tour-nav-" + grp.id}
              className="lc-dock-btn"
              onClick={function(){
                setTab(grp.defaultTab);
                playTick();
                triggerHaptic("tick");
                if (tourActiveRef.current && tourStepRef.current === 4 && grp.id === "codex") {
                  setTourCompleteBadge(true);
                  try { triggerConfettiBurst(); } catch (e) {}
                  if (soundOn) playBeep("achievement");
                }
              }}
              style={{
                flex: 1, maxWidth: 82,
                display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center",
                background: isActive ? (T.isLight ? "rgba(2,132,199,0.1)" : "rgba(56,189,248,0.14)") : "transparent",
                border: isActive ? ("1px solid " + (T.isLight ? "rgba(2,132,199,0.28)" : "rgba(56,189,248,0.34)")) : "1px solid transparent",
                borderRadius: 14, padding:"5px 4px",
                color: isActive ? activeColor : inactiveColor,
                cursor:"pointer", position:"relative", fontFamily:"inherit"
              }}
            >
              <LabIcon name={grp.icon} size={19} color={isActive ? activeColor : inactiveColor} glow={isActive ? (T.isLight ? "rgba(2,132,199,0.25)" : "rgba(56,189,248,0.5)") : false} />
              <span style={{ fontSize:11, fontWeight:isActive?800:600, letterSpacing:"0.02em", marginTop:2, whiteSpace:"nowrap" }}>{grp.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

/* ═══ MAIN MENU ═══ */
function MainMenu(props) {
  var theme = props.theme || "dark";
  var isLight = theme === "light";
  var T = themeStyles(theme);

  var discoveryStats = useMemo(function() {
    var count = 0;
    try {
      var saved = localStorage.getItem("labcraft_v2_log");
      if (saved) {
        var arr = JSON.parse(saved);
        if (Array.isArray(arr)) count = arr.length;
      }
    } catch(e) {}
    var total = (typeof RXN !== "undefined" && RXN && RXN.length) ? RXN.length : 30;
    var pct = Math.min(100, Math.round((count / Math.max(1, total)) * 100));
    var rank = "Apprentice";
    if (count >= 22) rank = "Chief Chemist";
    else if (count >= 12) rank = "Alchemist";
    else if (count >= 5) rank = "Researcher";
    return { count: count, total: total, pct: pct, rank: rank };
  }, []);

  var bentoCardBase = {
    background: T.glassBg,
    border: "1px solid " + T.glassBorder,
    borderRadius: 16,
    padding: "13px 13px 12px",
    boxShadow: T.cardShadow,
    backdropFilter: "blur(14px)",
    cursor: "pointer",
    fontFamily: "inherit",
    textAlign: "left",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    gap: 10,
    minWidth: 0,
    position: "relative",
    overflow: "hidden"
  };

  var tagPill = function(label, color) {
    return (
      <span style={{
        fontSize: 11,
        fontWeight: 800,
        letterSpacing: "0.06em",
        color: color,
        background: color + (isLight ? "1a" : "22"),
        border: "1px solid " + color + "40",
        padding: "2px 7px",
        borderRadius: 999,
        whiteSpace: "nowrap",
        flexShrink: 0
      }}>{label}</span>
    );
  };

  return (
    <div style={{ position:"fixed", inset:0, background:T.bg, overflowY:"auto", fontFamily:T.fontSans, color:T.text, padding:"14px 16px 28px", display:"flex", flexDirection:"column", alignItems:"center" }}>
      <div style={{ width:"100%", maxWidth:420, margin:"0 auto", display:"flex", flexDirection:"column", gap:14 }}>

        {/* 1. TOP UTILITY & SCIENTIST STATUS BAR */}
        <div style={{
          display:"flex", alignItems:"center", justifyContent:"space-between", gap:8,
          padding:"8px 10px 8px 12px", borderRadius:999,
          background:T.glassBg, border:"1px solid " + T.glassBorder,
          boxShadow:T.cardShadow, backdropFilter:"blur(14px)"
        }}>
          <div style={{ display:"flex", alignItems:"center", gap:8, minWidth:0, flex:1 }}>
            <span style={{
              fontSize:11, fontWeight:800, letterSpacing:"0.04em",
              color:"#00e676", background:"rgba(0,230,118,0.14)",
              border:"1px solid rgba(0,230,118,0.35)",
              padding:"3px 8px", borderRadius:999, whiteSpace:"nowrap"
            }}>{discoveryStats.rank}</span>
            <div style={{ display:"flex", alignItems:"center", gap:6, minWidth:0, flex:1 }}>
              <div style={{ flex:1, height:5, borderRadius:999, background:T.pillBg, overflow:"hidden", minWidth:36 }}>
                <div style={{ width:discoveryStats.pct + "%", height:"100%", borderRadius:999, background:"linear-gradient(90deg,#00e676,#38bdf8)" }} />
              </div>
              <span className="font-mono tabular-nums" style={{ fontSize:11, fontWeight:700, color:T.textDim, whiteSpace:"nowrap" }}>
                {discoveryStats.count}/{discoveryStats.total}
              </span>
            </div>
          </div>
          <div style={{ display:"flex", alignItems:"center", gap:6, flexShrink:0 }}>
            <button
              onClick={function(){ props.onOpenScientistID(); playBeep("tick"); }}
              title="Mad Scientist ID"
              style={{ width:32, height:32, borderRadius:"50%", border:"1px solid rgba(0,230,118,0.35)", background:"rgba(0,230,118,0.12)", color:"#00e676", display:"flex", alignItems:"center", justifyContent:"center", cursor:"pointer" }}
            >
              <LabIcon name="idcard" size={16} color="#00e676" />
            </button>
            <button
              onClick={function(){ props.setTheme(isLight?"dark":"light"); playBeep("tick"); }}
              title="Toggle Theme"
              style={{ width:32, height:32, borderRadius:"50%", border:"1px solid " + T.border, background:T.pillBg, color:isLight?"#f59e0b":"#fbbf24", display:"flex", alignItems:"center", justifyContent:"center", cursor:"pointer" }}
            >
              <LabIcon name={isLight?"moon":"sun"} size={16} color={isLight?"#475569":"#fbbf24"} />
            </button>
          </div>
        </div>

        {/* 2. HERO HEADER + DAILY SPOTLIGHT PILL */}
        <div style={{ display:"flex", flexDirection:"column", alignItems:"center", textAlign:"center", padding:"6px 0 2px", position:"relative" }}>
          <div style={{ position:"relative", display:"flex", alignItems:"center", justifyContent:"center", width:96, height:96 }}>
            <div style={{ position:"absolute", inset:4, borderRadius:"50%", background:"radial-gradient(circle, rgba(0,230,118,0.28) 0%, rgba(56,189,248,0.12) 48%, transparent 72%)", filter:"blur(10px)" }} />
            <div style={{ animation:"float 2.8s ease-in-out infinite", position:"relative", zIndex:1 }}>
              <LabIcon name="emblem" size={78} color="#00e676" glow="rgba(0,230,118,0.45)" />
            </div>
          </div>

          <h1 style={{
            marginTop:4, fontSize:"clamp(28px, 7vw, 34px)", fontWeight:900,
            letterSpacing:"-0.02em", lineHeight:1.05,
            background:"linear-gradient(90deg,#00e676,#38bdf8)",
            WebkitBackgroundClip:"text", WebkitTextFillColor:"transparent"
          }}>LAB CRAFT</h1>
          <div style={{ marginTop:5, fontSize:11, fontWeight:700, letterSpacing:"0.22em", color:T.textDim }}>
            MIX • REACT • DISCOVER
          </div>

          {(function(){
            try {
              var spot = getDailySpotlight();
              if (!spot || !spot.element) return null;
              return (
                <div style={{
                  marginTop:14, width:"100%", padding:"10px 14px", borderRadius:16,
                  background:T.glassBg, border:"1px solid rgba(0,230,118,0.28)",
                  boxShadow:T.cardShadow, backdropFilter:"blur(12px)",
                  display:"flex", alignItems:"center", gap:12, textAlign:"left"
                }}>
                  <div style={{
                    width:40, height:40, borderRadius:11, flexShrink:0,
                    background:"linear-gradient(135deg, rgba(0,230,118,0.22), rgba(56,189,248,0.18))",
                    border:"1px solid rgba(0,230,118,0.4)",
                    display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center"
                  }}>
                    <span className="font-mono tabular-nums" style={{ fontSize:11, fontWeight:700, color:"#00e676", lineHeight:1 }}>{spot.element.n}</span>
                    <span className="font-mono" style={{ fontSize:15, fontWeight:900, color:T.text, lineHeight:1.1 }}>{spot.element.sym}</span>
                  </div>
                  <div style={{ minWidth:0, flex:1 }}>
                    <div style={{ fontSize:11, fontWeight:800, color:"#00e676", letterSpacing:"0.04em" }}>
                      DAILY SPOTLIGHT • {spot.element.name}
                    </div>
                    <div style={{ fontSize:12, color:T.textDim, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis", marginTop:2 }}>
                      {spot.quest ? spot.quest.text : "Discover today's featured element"}
                    </div>
                  </div>
                </div>
              );
            } catch(e) { return null; }
          })()}
        </div>

        {/* 3. PRIMARY HERO CTA */}
        <button
          onClick={function(){ props.onPlay(); playBeep("tick"); }}
          style={{
            position:"relative", overflow:"hidden",
            width:"100%", padding:"16px 20px",
            background:"linear-gradient(135deg, #00e676 0%, #00c853 55%, #0ea5e9 100%)",
            border:"1px solid rgba(255,255,255,0.28)", borderRadius:16,
            fontSize:16, fontWeight:900, letterSpacing:"0.08em", color:"#04120a",
            cursor:"pointer", fontFamily:"inherit",
            display:"flex", alignItems:"center", justifyContent:"center", gap:10,
            animation:"glow 2.4s ease-in-out infinite"
          }}
        >
          <span style={{
            position:"absolute", top:0, left:0, width:"42%", height:"100%",
            background:"linear-gradient(90deg, transparent, rgba(255,255,255,0.36), transparent)",
            animation:"sheen 3.2s ease-in-out infinite", pointerEvents:"none"
          }} />
          <LabIcon name="play" size={18} color="#04120a" />
          <span>ENTER 2D LAB</span>
        </button>

        {/* 4. 2-COLUMN BENTO GRID FOR MODES */}
        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10 }}>

          {/* Full-Width Featured: REAL LAB 3D */}
          <button
            onClick={function(){ props.onOpenRealLab(); playBeep("tick"); }}
            style={{
              ...bentoCardBase,
              gridColumn:"1 / -1",
              flexDirection:"row",
              alignItems:"center",
              padding:"14px 14px",
              background: isLight
                ? "linear-gradient(135deg, rgba(255,255,255,0.88), rgba(224,242,254,0.85))"
                : "linear-gradient(135deg, rgba(14,24,46,0.88), rgba(8,47,73,0.45))",
              animation:"borderPulse 3s ease-in-out infinite"
            }}
          >
            <div style={{
              width:44, height:44, borderRadius:12, flexShrink:0,
              background:"rgba(56,189,248,0.16)", border:"1px solid rgba(56,189,248,0.4)",
              display:"flex", alignItems:"center", justifyContent:"center"
            }}>
              <LabIcon name="reallab" size={24} color="#38bdf8" glow="rgba(56,189,248,0.5)" />
            </div>
            <div style={{ minWidth:0, flex:1 }}>
              <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:6 }}>
                <span style={{ fontSize:14, fontWeight:800, color:T.text, letterSpacing:"-0.01em" }}>REAL LAB 3D</span>
                {tagPill("3D • LIVE", "#38bdf8")}
              </div>
              <div style={{ fontSize:11, color:T.textDim, marginTop:3, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>
                Ghar Ka Lab • Safety • Electrolysis
              </div>
            </div>
            <LabIcon name="arrow" size={16} color="#38bdf8" />
          </button>

          {/* Bento 1: Chemle */}
          <button onClick={function(){ props.onOpenChemle(); playBeep("tick"); }} style={bentoCardBase}>
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:6 }}>
              <div style={{ width:36, height:36, borderRadius:10, background:"rgba(0,230,118,0.14)", border:"1px solid rgba(0,230,118,0.32)", display:"flex", alignItems:"center", justifyContent:"center" }}>
                <LabIcon name="chemle" size={20} color="#00e676" glow="rgba(0,230,118,0.4)" />
              </div>
              {tagPill("DAILY", "#00e676")}
            </div>
            <div>
              <div style={{ fontSize:14, fontWeight:800, color:T.text }}>Chemle</div>
              <div style={{ fontSize:11, color:T.textDim, marginTop:2, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>Mystery element puzzle</div>
            </div>
          </button>

          {/* Bento 2: Mega FX */}
          <button onClick={function(){ props.onOpenMegaFX(); playBeep("tick"); }} style={bentoCardBase}>
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:6 }}>
              <div style={{ width:36, height:36, borderRadius:10, background:"rgba(244,63,94,0.14)", border:"1px solid rgba(244,63,94,0.32)", display:"flex", alignItems:"center", justifyContent:"center" }}>
                <LabIcon name="megafx" size={20} color="#fb7185" glow="rgba(251,113,133,0.45)" />
              </div>
              {tagPill("VIRAL", "#fb7185")}
            </div>
            <div>
              <div style={{ fontSize:14, fontWeight:800, color:T.text }}>Mega FX</div>
              <div style={{ fontSize:11, color:T.textDim, marginTop:2, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>Volcano • Luminol glow</div>
            </div>
          </button>

          {/* Bento 3: Periodic Table */}
          <button onClick={function(){ props.onOpenPeriodic(); playBeep("tick"); }} style={bentoCardBase}>
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:6 }}>
              <div style={{ width:36, height:36, borderRadius:10, background:"rgba(56,189,248,0.14)", border:"1px solid rgba(56,189,248,0.32)", display:"flex", alignItems:"center", justifyContent:"center" }}>
                <LabIcon name="periodic" size={20} color="#38bdf8" glow="rgba(56,189,248,0.4)" />
              </div>
              {tagPill("118", "#38bdf8")}
            </div>
            <div>
              <div style={{ fontSize:14, fontWeight:800, color:T.text }}>Periodic Table</div>
              <div style={{ fontSize:11, color:T.textDim, marginTop:2, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>NEET / JEE mnemonics</div>
            </div>
          </button>

          {/* Bento 4: Mole Day Hub */}
          <button onClick={function(){ props.onOpenMole(); playBeep("tick"); }} style={bentoCardBase}>
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:6 }}>
              <div style={{ width:36, height:36, borderRadius:10, background:"rgba(236,72,153,0.14)", border:"1px solid rgba(236,72,153,0.32)", display:"flex", alignItems:"center", justifyContent:"center" }}>
                <LabIcon name="mole" size={20} color="#f472b6" glow="rgba(244,114,182,0.4)" />
              </div>
              {tagPill("STUDIO", "#f472b6")}
            </div>
            <div>
              <div style={{ fontSize:14, fontWeight:800, color:T.text }}>Mole Day Hub</div>
              <div style={{ fontSize:11, color:T.textDim, marginTop:2, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>Crafts & project ideas</div>
            </div>
          </button>

          {/* Bento 5: Tools & Quiz */}
          <button onClick={function(){ if (props.onOpenTools) props.onOpenTools(); else props.onOpenCampaign(); playBeep("tick"); }} style={bentoCardBase}>
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:6 }}>
              <div style={{ width:36, height:36, borderRadius:10, background:"rgba(168,85,247,0.14)", border:"1px solid rgba(168,85,247,0.32)", display:"flex", alignItems:"center", justifyContent:"center" }}>
                <LabIcon name="tools" size={20} color="#c084fc" glow="rgba(192,132,252,0.4)" />
              </div>
              {tagPill("LAB KIT", "#c084fc")}
            </div>
            <div>
              <div style={{ fontSize:14, fontWeight:800, color:T.text }}>Tools & Quiz</div>
              <div style={{ fontSize:11, color:T.textDim, marginTop:2, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>Molarity, pH & tests</div>
            </div>
          </button>

          {/* Bento 6: Pro Upgrade */}
          <button
            onClick={function(){ props.onOpenPro(); playBeep("tick"); }}
            style={{
              ...bentoCardBase,
              border: props.isPro ? "1px solid rgba(0,230,118,0.45)" : "1px solid rgba(251,191,36,0.45)",
              background: props.isPro
                ? "linear-gradient(135deg, rgba(0,230,118,0.14), rgba(56,189,248,0.08))"
                : "linear-gradient(135deg, rgba(251,191,36,0.14), rgba(245,158,11,0.08))"
            }}
          >
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:6 }}>
              <div style={{ width:36, height:36, borderRadius:10, background:props.isPro?"rgba(0,230,118,0.16)":"rgba(251,191,36,0.16)", border:"1px solid "+(props.isPro?"rgba(0,230,118,0.38)":"rgba(251,191,36,0.38)"), display:"flex", alignItems:"center", justifyContent:"center" }}>
                <LabIcon name="crown" size={20} color={props.isPro?"#00e676":"#fbbf24"} glow={props.isPro?"rgba(0,230,118,0.45)":"rgba(251,191,36,0.45)"} />
              </div>
              {tagPill(props.isPro ? "ACTIVE" : "AD-FREE", props.isPro ? "#00e676" : "#fbbf24")}
            </div>
            <div>
              <div style={{ fontSize:14, fontWeight:800, color:T.text }}>{props.isPro ? "Pro Unlocked" : "Lab Craft Pro"}</div>
              <div style={{ fontSize:11, color:T.textDim, marginTop:2, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>
                {props.isPro ? "Manage ad-free pass" : "Remove ads • Offline"}
              </div>
            </div>
          </button>

        </div>

        <div style={{ marginTop:4, fontSize:11, color:T.textMute, textAlign:"center", letterSpacing:"0.02em" }}>
          Offline Chemistry Sandbox • 54+ Reactions • 3D Lab
        </div>
      </div>
    </div>
  );
}

/* ═══ LAB CRAFT PRO PAYWALL MODAL (Google Play Billing) ═══ */
function ProUpgradeModal(props) {
  var billing = props.billingState || {};
  var isPro = !!billing.isPro;
  var activePlan = billing.activePlan || "";
  var monthlyPrice = billing.monthlyPrice || "₹199";
  var lifetimePrice = billing.lifetimePrice || "₹999";
  var isLight = props.theme === "light";
  var bg = isLight ? "#ffffff" : "#0b101d";
  var cardBg = isLight ? "#f4f7fb" : "rgba(255,255,255,0.04)";
  var text = isLight ? "#1a1f2c" : "#eef2ff";
  var dim = isLight ? "#5a6378" : "#94a3b8";

  var [selectedPlan, setSelectedPlan] = useState("lifetime");
  var [busy, setBusy] = useState(false);

  useEffect(function() {
    if (props.billingFeedback) setBusy(false);
  }, [props.billingFeedback]);

  useEffect(function() {
    return window.pushBackHandler(function() {
      props.onClose();
      return true;
    });
  }, [props.onClose]);

  function handleSubscribeOrBuy(plan) {
    setBusy(true);
    playBeep("tick");
    props.onPurchase(plan);
    setTimeout(function() { setBusy(false); }, 4000);
  }

  function handleRestore() {
    setBusy(true);
    playBeep("tick");
    props.onRestore();
    setTimeout(function() { setBusy(false); }, 4000);
  }

  return (
    <div
      style={{ position:"fixed",inset:0,zIndex:10050,background:"rgba(3,5,14,0.92)",backdropFilter:"blur(10px)",display:"flex",alignItems:"center",justifyContent:"center",padding:14,overflowY:"auto",fontFamily:"var(--font-mono)" }}
      onClick={props.onClose}
    >
      <div
        onClick={function(e){ e.stopPropagation(); }}
        style={{ width:"100%",maxWidth:420,maxHeight:"92vh",overflowY:"auto",background:bg,border:"2px solid "+(isPro?"#00e676":"#ffd700"),borderRadius:20,padding:18,boxShadow:isPro?"0 14px 48px rgba(0,230,118,.28)":"0 14px 48px rgba(255,215,0,.28)",color:text }}
      >
        <div style={{ display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:12 }}>
          <div style={{ display:"flex",alignItems:"center",gap:10 }}>
            <div style={{ width:42,height:42,borderRadius:12,background:isPro?"rgba(0,230,118,.15)":"rgba(255,215,0,.15)",border:"1.5px solid "+(isPro?"#00e676":"#ffd700"),display:"flex",alignItems:"center",justifyContent:"center",fontSize:22 }}>
              👑
            </div>
            <div>
              <div style={{ fontSize:16,fontWeight:900,color:isPro?"#00e676":"#ffd700",letterSpacing:0.6 }}>
                {isPro ? "LAB CRAFT PRO ACTIVE" : "LAB CRAFT PRO"}
              </div>
              <div style={{ fontSize:11,color:dim }}>
                {isPro ? (activePlan === "lifetime" ? "Lifetime Ad-Free Pass Active" : "Monthly PRO Subscription Active") : "100% Ad-Free Chemistry Sandbox"}
              </div>
            </div>
          </div>
          <button
            onClick={props.onClose}
            style={{ width:30,height:30,borderRadius:"50%",border:"none",background:cardBg,color:dim,fontSize:16,cursor:"pointer" }}
          >✕</button>
        </div>

        <div style={{ background:cardBg,border:"1px solid "+(isLight?"rgba(0,0,0,.08)":"rgba(255,255,255,.08)"),borderRadius:12,padding:12,marginBottom:14,display:"flex",flexDirection:"column",gap:7,fontSize:12 }}>
          <div style={{ display:"flex",alignItems:"center",gap:8 }}><span>🚫</span><span><strong>Zero Banner & Zero Interstitial Ads</strong> across all labs</span></div>
          <div style={{ display:"flex",alignItems:"center",gap:8 }}><span>⚡</span><span><strong>Pure Distraction-Free Study</strong> for NEET, JEE & Chemle</span></div>
          <div style={{ display:"flex",alignItems:"center",gap:8 }}><span>📡</span><span><strong>100% Offline Ready</strong> — works smoothly in every region</span></div>
          <div style={{ display:"flex",alignItems:"center",gap:8 }}><span>🏅</span><span><strong>Support Lab Craft</strong> new reactions & simulations</span></div>
        </div>

        {props.billingFeedback && (
          <div style={{
            marginBottom:12,padding:"8px 12px",borderRadius:10,fontSize:11,fontWeight:700,lineHeight:1.4,
            background:props.billingFeedback.status==="purchased"?"rgba(0,230,118,.15)":props.billingFeedback.status==="pending"?"rgba(255,215,0,.15)":"rgba(64,196,255,.12)",
            border:"1px solid "+(props.billingFeedback.status==="purchased"?"#00e676":props.billingFeedback.status==="pending"?"#ffd700":"#40c4ff"),
            color:text
          }}>
            {props.billingFeedback.message}
          </div>
        )}

        {!isPro && (
          <div style={{ display:"flex",flexDirection:"column",gap:10,marginBottom:14 }}>
            {/* Plan 1: Monthly Subscription ₹199/month */}
            <div
              onClick={function(){ setSelectedPlan("monthly"); playBeep("tick"); }}
              style={{
                padding:12,borderRadius:14,cursor:"pointer",
                background:selectedPlan==="monthly"?"rgba(0,229,255,.12)":cardBg,
                border:selectedPlan==="monthly"?"2px solid #00e5ff":("1.5px solid "+(isLight?"rgba(0,0,0,.1)":"rgba(255,255,255,.1)")),
                display:"flex",justifyContent:"space-between",alignItems:"center",gap:10
              }}
            >
              <div>
                <div style={{ fontSize:11,fontWeight:900,color:"#00e5ff",letterSpacing:0.8 }}>MONTHLY SUBSCRIPTION</div>
                <div style={{ fontSize:14,fontWeight:900,marginTop:2 }}>Lab Craft PRO Monthly</div>
                <div style={{ fontSize:11,color:dim,marginTop:2 }}>Auto-renews monthly • Cancel anytime</div>
              </div>
              <div style={{ textAlign:"right",flexShrink:0 }}>
                <div style={{ fontSize:18,fontWeight:900,color:"#00e5ff" }}>{monthlyPrice}</div>
                <div style={{ fontSize:11,color:dim }}>/ month</div>
              </div>
            </div>

            {/* Plan 2: Lifetime One-Time Purchase ₹999 */}
            <div
              onClick={function(){ setSelectedPlan("lifetime"); playBeep("tick"); }}
              style={{
                position:"relative",padding:12,borderRadius:14,cursor:"pointer",
                background:selectedPlan==="lifetime"?"rgba(255,215,0,.14)":cardBg,
                border:selectedPlan==="lifetime"?"2px solid #ffd700":("1.5px solid "+(isLight?"rgba(0,0,0,.1)":"rgba(255,255,255,.1)")),
                display:"flex",justifyContent:"space-between",alignItems:"center",gap:10
              }}
            >
              <span style={{ position:"absolute",top:-9,right:12,background:"linear-gradient(135deg,#ffd700,#ff9100)",color:"#000",fontSize:11,fontWeight:900,padding:"2px 8px",borderRadius:10 }}>
                BEST VALUE • ONE-TIME
              </span>
              <div>
                <div style={{ fontSize:11,fontWeight:900,color:"#ffd700",letterSpacing:0.8 }}>ONE-TIME PURCHASE</div>
                <div style={{ fontSize:14,fontWeight:900,marginTop:2 }}>Lifetime Pro Unlock</div>
                <div style={{ fontSize:11,color:dim,marginTop:2 }}>Pay once, keep Ad-Free forever</div>
              </div>
              <div style={{ textAlign:"right",flexShrink:0 }}>
                <div style={{ fontSize:18,fontWeight:900,color:"#ffd700" }}>{lifetimePrice}</div>
                <div style={{ fontSize:11,color:dim }}>one-time</div>
              </div>
            </div>

            <button
              onClick={function(){ handleSubscribeOrBuy(selectedPlan); }}
              disabled={busy}
              style={{
                width:"100%",padding:"13px 16px",borderRadius:12,border:"none",cursor:busy?"wait":"pointer",
                background:selectedPlan==="lifetime"?"linear-gradient(135deg,#ffd700,#ff9100)":"linear-gradient(135deg,#00e5ff,#00e676)",
                color:"#000",fontSize:14,fontWeight:900,fontFamily:"inherit",letterSpacing:0.5,
                boxShadow:"0 4px 18px rgba(255,215,0,.28)",opacity:busy?0.75:1
              }}
            >
              {busy ? "CONNECTING GOOGLE PLAY..." : (selectedPlan==="lifetime" ? ("UNLOCK LIFETIME FOR " + lifetimePrice) : ("SUBSCRIBE FOR " + monthlyPrice + " / MONTH"))}
            </button>
          </div>
        )}

        <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,paddingTop:8,borderTop:"1px solid "+(isLight?"rgba(0,0,0,.08)":"rgba(255,255,255,.08)") }}>
          <button
            onClick={handleRestore}
            disabled={busy}
            style={{ background:"transparent",border:"1px solid "+(isLight?"rgba(0,0,0,.18)":"rgba(255,255,255,.2)"),borderRadius:8,padding:"7px 12px",color:dim,fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit" }}
          >
            🔄 Restore Purchase
          </button>
          <span style={{ fontSize:11,color:dim,textAlign:"right" }}>
            Billed securely via Google Play
          </span>
        </div>
      </div>
    </div>
  );
}

function LoadingDialog(props) {
  return (
    <div style={{ position:"fixed",inset:0,background:"rgba(6,7,16,.92)",backdropFilter:"blur(4px)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",fontFamily:"var(--font-mono)",zIndex:10000 }}>
      <div style={{ width:48,height:48,border:"3px solid rgba(0,230,118,.15)",borderTopColor:"#00e676",borderRadius:"50%",animation:"spin 1s linear infinite" }}/>
      <div style={{ marginTop:18,fontSize:15,fontWeight:700,color:"#00e676",letterSpacing:2 }}>{props.message || "LOADING..."}</div>
      {props.sub && <div style={{ marginTop:6,fontSize:12,color:"#7a8599",letterSpacing:1 }}>{props.sub}</div>}
    

</div>
  );
}

function App() {
  const [screen, setScreen] = useState("lab");
  const [theme, setTheme] = useState(function() {
    try {
      return localStorage.getItem("labcraft_v2_theme") || "dark";
    } catch(e) { return "dark"; }
  });

  const [billingState, setBillingState] = useState(function() {
    var fallback = {
      isPro: false,
      activePlan: "",
      monthlyPrice: "₹199",
      lifetimePrice: "₹999",
      storeReady: false
    };
    try {
      if (window.Android && typeof window.Android.getBillingStateJson === "function") {
        var parsed = JSON.parse(window.Android.getBillingStateJson());
        window._labCraftIsPro = !!parsed.isPro;
        return parsed;
      }
    } catch(e) {}
    return fallback;
  });
  const [showProModal, setShowProModal] = useState(false);
  const [billingFeedback, setBillingFeedback] = useState(null);

  useEffect(function() {
    window.onLabCraftBillingUpdate = function(nextState) {
      if (!nextState) return;
      window._labCraftIsPro = !!nextState.isPro;
      setBillingState(nextState);
    };
    window.onLabCraftBillingEvent = function(evt) {
      if (!evt) return;
      setBillingFeedback(evt);
      if (evt.status === "purchased") {
        try {
          playBeep("achievement");
          triggerHaptic("achievement");
          triggerConfettiBurst();
        } catch(e) {}
      }
    };
    return function() {
      window.onLabCraftBillingUpdate = null;
      window.onLabCraftBillingEvent = null;
    };
  }, []);

  const handleOpenPro = useCallback(function() {
    setBillingFeedback(null);
    setShowProModal(true);
  }, []);

  const handlePurchasePlan = useCallback(function(planType) {
    if (window.Android && typeof window.Android.purchasePro === "function") {
      try {
        window.Android.purchasePro(planType);
      } catch(e) {
        setBillingFeedback({ status: "error", message: "Failed to start Google Play checkout." });
      }
    } else {
      setBillingFeedback({
        status: "info",
        message: "Preview mode: Google Play Billing checkout (" + (planType === "lifetime" ? "₹999 one-time" : "₹199/month") + ") runs inside the Android app."
      });
    }
  }, []);

  const handleRestorePurchases = useCallback(function() {
    if (window.Android && typeof window.Android.restorePurchases === "function") {
      try {
        window.Android.restorePurchases();
      } catch(e) {
        setBillingFeedback({ status: "error", message: "Could not contact Google Play." });
      }
    } else {
      setBillingFeedback({ status: "info", message: "Preview mode: Restore Purchases works on Android devices signed in with Google Play." });
    }
  }, []);

  useEffect(function() {
    try { localStorage.setItem("labcraft_v2_theme", theme); } catch(e){}
    // Drives the readable light-mode text colours in index.html
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const screenRef = useRef(screen);
  useEffect(function() { screenRef.current = screen; }, [screen]);

  useEffect(function() {
    return window.pushBackHandler(function() {
      var s = screenRef.current;
      if (s === "lab") { setInitialModal(null); setScreen("menu"); return true; }
      return false;
    }, true);
  }, []);

  const [initialTab, setInitialTab] = useState("lab");
  const [initialModal, setInitialModal] = useState(null);

  const handlePlay = useCallback(function() {
    setInitialTab("lab");
    setScreen("loading");
    setTimeout(function() {
      setScreen("lab");
    }, 50);
  }, []);

  const handleOpenScientistID = useCallback(function() {
    setInitialModal("scientistId");
    setInitialTab("lab");
    setScreen("loading");
    setTimeout(function() {
      setScreen("lab");
    }, 50);
  }, []);

  const handleOpenMegaFX = useCallback(function() {
    setInitialModal("megafx");
    setInitialTab("lab");
    setScreen("loading");
    setTimeout(function() {
      setScreen("lab");
    }, 50);
  }, []);

  const handleOpenChemle = useCallback(function() {
    setInitialTab("chemle");
    setScreen("loading");
    setTimeout(function() {
      setScreen("lab");
    }, 50);
  }, []);

  const handleOpenPeriodic = useCallback(function() {
    setInitialTab("periodic");
    setScreen("loading");
    setTimeout(function() {
      setScreen("lab");
    }, 50);
  }, []);

  const handleOpenMole = useCallback(function() {
    setInitialTab("mole");
    setScreen("loading");
    setTimeout(function() {
      setScreen("lab");
    }, 50);
  }, []);

  const handleOpenRealLab = useCallback(function() {
    setInitialTab("reallab");
    setScreen("loading");
    setTimeout(function() {
      setScreen("lab");
    }, 50);
  }, []);

  const handleOpenCampaign = useCallback(function() {
    setInitialTab("challenge");
    setScreen("loading");
    setTimeout(function() {
      setScreen("lab");
    }, 50);
  }, []);

  const handleOpenTools = useCallback(function() {
    setInitialTab("calc");
    setScreen("loading");
    setTimeout(function() {
      setScreen("lab");
    }, 50);
  }, []);

  return (
    <React.Fragment>
      {screen === "menu" && (
        <MainMenu
          onPlay={handlePlay}
          onOpenCampaign={handleOpenCampaign}
          onOpenRealLab={handleOpenRealLab}
          onOpenMole={handleOpenMole}
          onOpenPeriodic={handleOpenPeriodic}
          onOpenChemle={handleOpenChemle}
          onOpenMegaFX={handleOpenMegaFX}
          onOpenScientistID={handleOpenScientistID}
          onOpenTools={handleOpenTools}
          onOpenPro={handleOpenPro}
          isPro={!!billingState.isPro}
          billingState={billingState}
          theme={theme}
          setTheme={setTheme}
        />
      )}
      {screen === "loading" && <LoadingDialog message="PREPARING LAB" sub="Setting up elements & reactions" />}
      {screen !== "menu" && screen !== "loading" && (
        <LabCraft
          theme={theme}
          setTheme={setTheme}
          initialTab={initialTab}
          initialModal={initialModal}
          isPro={!!billingState.isPro}
          billingState={billingState}
          onOpenPro={handleOpenPro}
        />
      )}
      {showProModal && (
        <ProUpgradeModal
          theme={theme}
          billingState={billingState}
          billingFeedback={billingFeedback}
          onPurchase={handlePurchasePlan}
          onRestore={handleRestorePurchases}
          onClose={function(){ setShowProModal(false); }}
        />
      )}
    </React.Fragment>
  );
}

/* Shows a recovery screen instead of a blank page when a render fails */
class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error, info) { console.error("Lab Craft render error", error, info && info.componentStack); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" style={{ minHeight:"100vh",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:14,padding:24,textAlign:"center",background:"#050811",color:"#eef2ff",fontFamily:"var(--font-sans)" }}>
        <div style={{ fontSize:18,fontWeight:800 }}>Something went wrong in the lab</div>
        <div style={{ fontSize:14,color:"#94a3b8" }}>Your saved progress is safe. Reload to continue.</div>
        <button onClick={function(){ window.location.reload(); }} style={{ minHeight:48,padding:"0 24px",borderRadius:12,border:"none",background:"#00e676",color:"#04120a",fontSize:15,fontWeight:800,fontFamily:"inherit" }}>Reload</button>
      </div>
    );
  }
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<AppErrorBoundary><App /></AppErrorBoundary>);

