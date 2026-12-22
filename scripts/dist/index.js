"use strict";
const PHI = 0.618033;
const AXIS = 0.7237;
const SMOOTH_SPEED = 10.5;
const LOOKAHEAD = 5;
const panels = Array.from(document.querySelectorAll(".panel"));
const spiral = document.querySelector("#spiral");
const arcSvg = document.querySelector("#arcCanvas");
const arcPath = document.querySelector("#arcPath");
const currentNode = document.querySelector("#current");
const totalNode = document.querySelector("#total");
const labelNode = document.querySelector("#label");
const dotsNode = document.querySelector("#dots");
const edgeGreeting = document.querySelector("#edgeGreeting");
const themeColorMeta = document.querySelector('meta[name="theme-color"]');
const modeButtons = Array.from(document.querySelectorAll("[data-mode]"));
const modeTexts = Array.from(document.querySelectorAll("[data-mode-text]"));
const bootNode = document.querySelector(".boot");
const panelMeta = panels.map((panel) => ({
    bg: panel.dataset.bg || "#efe8da",
    fg: panel.dataset.fg || "#1f2d3a",
    label: panel.dataset.label || "Section",
}));
let dotButtons = [];
let rotation = 90;
let currentSection = -1;
let baseSection = 0;
let lastRawSection = Number.NaN;
let lastSpiraling = null;
let lastPointerNone = null;
let viewportWidth = window.innerWidth;
let viewportHeight = window.innerHeight;
let animTarget = null;
let animFocus = false;
let animLastTime = 0;
let rafId = 0;
let snapTimer = 0;
let resizeTimer = 0;
let listMode = false;
let touchX = 0;
let touchY = 0;
let touchVelocity = 0;
function clamp(value, minimum, maximum) {
    return value < minimum ? minimum : value > maximum ? maximum : value;
}
function sectionFromRotation() {
    return Math.floor((rotation - 30) / -90);
}
function geometry() {
    const viewWidth = window.innerWidth;
    const viewHeight = window.innerHeight;
    const portrait = viewWidth < 960 && viewHeight > viewWidth;
    const heightRatio = portrait ? 1 / PHI : PHI;
    const width = Math.min(viewWidth, viewHeight / heightRatio);
    const height = width * heightRatio;
    return {
        left: (viewWidth - width) / 2,
        top: (viewHeight - height) / 2,
        width,
        height,
        originX: portrait ? width * (1 - AXIS) : width * AXIS,
        originY: portrait ? (width / PHI) * AXIS : width * PHI * AXIS,
        size: portrait ? width : width * PHI,
    };
}
function drawGuide() {
    if (!arcSvg || !arcPath || listMode)
        return;
    const width = viewportWidth;
    const height = viewportHeight;
    arcSvg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const fit = geometry();
    const centerX = fit.left + fit.originX;
    const centerY = fit.top + fit.originY;
    const maxRadius = Math.max(width, height) * 1.15;
    const parts = new Array(261);
    for (let step = 0; step <= 260; step += 1) {
        const angle = -Math.PI * 0.2 + step * 0.055;
        const radius = maxRadius * Math.exp(-0.19 * angle);
        const x = (centerX + Math.cos(angle) * radius).toFixed(1);
        const y = (centerY + Math.sin(angle) * radius).toFixed(1);
        parts[step] = step === 0 ? `M${x} ${y}` : `L${x} ${y}`;
    }
    arcPath.setAttribute("d", parts.join(""));
}
function rebasePanels(center) {
    baseSection = center;
    const minVisible = Math.max(0, center - 1);
    const maxVisible = Math.min(panels.length - 1, center + LOOKAHEAD);
    for (let i = 0; i < panels.length; i += 1) {
        const panel = panels[i];
        if (i < minVisible || i > maxVisible) {
            panel.style.visibility = "hidden";
            panel.style.transform = "scale(0)";
        }
        else {
            const rel = i - center;
            panel.style.visibility = "visible";
            panel.style.transform = `rotate(${90 * rel}deg) scale(${Math.pow(PHI, rel).toFixed(6)})`;
        }
        panel.setAttribute("aria-hidden", i === center ? "false" : "true");
    }
}
function applySectionState(rawSection) {
    const nextSection = clamp(rawSection, 0, panels.length - 1);
    const sectionChanged = nextSection !== currentSection;
    const spiraling = rawSection < 0 || rawSection >= panels.length;
    const pointerNone = rawSection >= panels.length;
    if (sectionChanged) {
        const prevSection = currentSection;
        currentSection = nextSection;
        const meta = panelMeta[currentSection];
        document.documentElement.style.setProperty("--active-bg", meta.bg);
        document.documentElement.style.setProperty("--active-fg", meta.fg);
        if (themeColorMeta)
            themeColorMeta.content = meta.bg;
        if (labelNode)
            labelNode.textContent = meta.label;
        document.title = `${meta.label} — Jairus Tanaka`;
        if (prevSection >= 0 && prevSection < dotButtons.length) {
            dotButtons[prevSection].classList.remove("is-active");
        }
        if (dotButtons[currentSection]) {
            dotButtons[currentSection].classList.add("is-active");
        }
        rebasePanels(currentSection);
    }
    for (let i = 0; i < panels.length; i += 1) {
        const isActive = i === currentSection && !spiraling;
        panels[i].classList.toggle("is-active", isActive);
    }
    if (currentNode) {
        currentNode.textContent = spiraling ? "LOST" : String(currentSection + 1);
    }
    if (spiraling !== lastSpiraling) {
        lastSpiraling = spiraling;
        document.body.classList.toggle("is-spiraling", spiraling);
    }
    if (edgeGreeting) {
        edgeGreeting.textContent = rawSection < 0 ? "Hello." : "Goodbye.";
        edgeGreeting.classList.toggle("has-solid-shadow", pointerNone);
    }
    if (spiral && pointerNone !== lastPointerNone) {
        lastPointerNone = pointerNone;
        spiral.style.pointerEvents = pointerNone ? "none" : "auto";
    }
}
function renderSpiral() {
    if (!spiral || listMode)
        return;
    const rawSection = sectionFromRotation();
    if (rawSection !== lastRawSection) {
        lastRawSection = rawSection;
        applySectionState(rawSection);
    }
    const localRot = rotation + baseSection * 90;
    const localScale = Math.pow(PHI, localRot / 90);
    spiral.style.transform = `rotate(${localRot.toFixed(3)}deg) scale(${localScale.toFixed(6)}) translateZ(0)`;
}
function frame(now) {
    rafId = 0;
    if (animTarget !== null) {
        const dt = animLastTime ? Math.min((now - animLastTime) / 1000, 0.05) : 1 / 60;
        animLastTime = now;
        const distance = animTarget - rotation;
        if (Math.abs(distance) <= 0.08) {
            const finalTarget = animTarget;
            const shouldFocus = animFocus;
            rotation = finalTarget;
            animTarget = null;
            animFocus = false;
            renderSpiral();
            if (shouldFocus && finalTarget <= 0 && finalTarget >= (panels.length - 1) * -90) {
                panels[clamp(Math.round(finalTarget / -90), 0, panels.length - 1)].focus({ preventScroll: true });
            }
            return;
        }
        const factor = 1 - Math.exp(-SMOOTH_SPEED * dt);
        rotation += distance * factor;
        renderSpiral();
        rafId = window.requestAnimationFrame(frame);
        return;
    }
    renderSpiral();
}
function scheduleRender() {
    if (!rafId) {
        rafId = window.requestAnimationFrame(frame);
    }
}
function buildSpiral() {
    if (!spiral || listMode)
        return;
    viewportWidth = window.innerWidth;
    viewportHeight = window.innerHeight;
    const { left, top, width, height, originX, originY, size } = geometry();
    const origin = `${Math.floor(originX)}px ${Math.floor(originY)}px`;
    document.documentElement.style.setProperty("--u", `${width / 100}px`);
    Object.assign(spiral.style, { inset: "auto", left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
    spiral.style.transformOrigin = origin;
    for (let i = 0; i < panels.length; i += 1) {
        const panel = panels[i];
        const meta = panelMeta[i];
        panel.style.width = `${size}px`;
        panel.style.height = `${size}px`;
        panel.style.transformOrigin = origin;
        panel.style.setProperty("--panel-bg", meta.bg);
        panel.style.setProperty("--panel-fg", meta.fg);
    }
    lastRawSection = Number.NaN;
    currentSection = -1;
    drawGuide();
    renderSpiral();
}
function animateTo(target, focus = false) {
    animTarget = target;
    animFocus = focus;
    animLastTime = 0;
    scheduleRender();
}
function goTo(index, focus = false, allowEdge = false) {
    const minimum = allowEdge ? -1 : 0;
    const maximum = allowEdge ? panels.length : panels.length - 1;
    animateTo(clamp(index, minimum, maximum) * -90, focus);
}
function scheduleSnap() {
    window.clearTimeout(snapTimer);
    snapTimer = window.setTimeout(() => {
        const rawTarget = sectionFromRotation();
        if (rawTarget < 0 || rawTarget >= panels.length)
            return;
        const target = clamp(rawTarget, 0, panels.length - 1);
        animateTo(target * -90);
    }, 220);
}
function setListMode(enabled) {
    listMode = enabled;
    animTarget = null;
    if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
    }
    document.body.classList.toggle("list-mode", enabled);
    for (let i = 0; i < modeButtons.length; i += 1) {
        modeButtons[i].setAttribute("aria-pressed", String(enabled));
    }
    for (let i = 0; i < modeTexts.length; i += 1) {
        modeTexts[i].textContent = enabled ? "Less" : "More";
    }
    for (let i = 0; i < panels.length; i += 1) {
        const panel = panels[i];
        panel.style.visibility = "visible";
        panel.setAttribute("aria-hidden", "false");
    }
    if (enabled) {
        spiral?.style.removeProperty("inset");
        ["left", "top", "width", "height"].forEach((property) => spiral?.style.removeProperty(property));
        document.documentElement.style.removeProperty("--u");
    }
    if (!enabled)
        buildSpiral();
}
function makeDots() {
    if (!dotsNode)
        return;
    dotsNode.innerHTML = "";
    const fragment = document.createDocumentFragment();
    dotButtons = panels.map((panel, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = index === 0 ? "is-active" : "";
        button.setAttribute("aria-label", `Go to ${panelMeta[index].label}`);
        button.addEventListener("click", () => goTo(index, true));
        fragment.appendChild(button);
        return button;
    });
    dotsNode.appendChild(fragment);
}
if (totalNode)
    totalNode.textContent = String(panels.length);
makeDots();
buildSpiral();
const dismissBoot = () => {
    document.body.classList.add("is-ready");
    if (bootNode) {
        const hideBoot = () => { bootNode.style.display = "none"; };
        bootNode.addEventListener("transitionend", hideBoot, { once: true });
        window.setTimeout(hideBoot, 650);
    }
};
window.setTimeout(dismissBoot, 260);
window.addEventListener("wheel", (event) => {
    if (listMode)
        return;
    event.preventDefault();
    animTarget = null;
    rotation -= clamp(event.deltaY / 6, -10, 10);
    rotation = clamp(rotation, -90 * (panels.length + 2), 180);
    scheduleRender();
    scheduleSnap();
}, { passive: false });
window.addEventListener("touchstart", (event) => {
    if (listMode)
        return;
    const touch = event.touches[0];
    if (!touch)
        return;
    touchX = touch.clientX;
    touchY = touch.clientY;
    touchVelocity = 0;
    animTarget = null;
}, { passive: true });
window.addEventListener("touchmove", (event) => {
    if (listMode)
        return;
    const touch = event.touches[0];
    if (!touch)
        return;
    event.preventDefault();
    const movement = (touchY - touch.clientY) + (touchX - touch.clientX) / 2;
    touchVelocity = movement;
    rotation -= movement / 3.5;
    rotation = clamp(rotation, -90 * (panels.length + 2), 180);
    touchX = touch.clientX;
    touchY = touch.clientY;
    scheduleRender();
}, { passive: false });
window.addEventListener("touchend", () => {
    if (listMode)
        return;
    const section = sectionFromRotation();
    const target = touchVelocity > 8 ? section + 1 : touchVelocity < -8 ? section - 1 : section;
    goTo(target, false, true);
}, { passive: true });
window.addEventListener("keydown", (event) => {
    if (listMode)
        return;
    if (event.key === "ArrowRight" || event.key === "ArrowDown" || event.key === "PageDown" || event.key === " ") {
        event.preventDefault();
        goTo(sectionFromRotation() + 1, true, true);
    }
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp" || event.key === "PageUp") {
        event.preventDefault();
        goTo(sectionFromRotation() - 1, true, true);
    }
    else if (event.key === "Home") {
        event.preventDefault();
        goTo(0, true);
    }
    else if (event.key === "End") {
        event.preventDefault();
        goTo(panels.length - 1, true);
    }
});
document.querySelectorAll("[data-next]").forEach((button) => button.addEventListener("click", (event) => { event.stopPropagation(); goTo(sectionFromRotation() + 1, true, true); }));
document.querySelectorAll("[data-prev]").forEach((button) => button.addEventListener("click", (event) => { event.stopPropagation(); goTo(sectionFromRotation() - 1, true, true); }));
modeButtons.forEach((button) => button.addEventListener("click", (event) => { event.stopPropagation(); setListMode(!listMode); }));
panels.forEach((panel, index) => panel.addEventListener("click", (event) => {
    if (listMode || event.target.closest("a, button"))
        return;
    goTo(index, true);
}));
arcSvg?.addEventListener("click", () => { if (document.body.classList.contains("is-spiraling"))
    goTo(0, true); });
window.addEventListener("resize", () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(buildSpiral, 100);
}, { passive: true });
