"use strict";
document.getElementById("year").textContent = new Date().getFullYear();
const target = window.MACHURA_CONFIG?.itUrl?.trim();
if (target) {
  try {
    const url = new URL(target);
    if (["https:", "http:"].includes(url.protocol)) {
      const link = document.createElement("a");
      link.className = "cta";
      link.href = url.href;
      link.textContent = "IT služby";
      document.getElementById("it-content").append(link);
    }
  } catch { /* Bez platné adresy panel zůstane bez odkazu. */ }
}
