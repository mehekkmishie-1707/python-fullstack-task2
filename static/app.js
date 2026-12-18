/* ============================================================================
   Maincrafts AuthPulse Hub (Task 2)
   Interactive Engine: Web Audio Synthesizer + Multi-Theme + Motion + FX
   ============================================================================ */

(() => {
    "use strict";

    // -----------------------------------------------------------------------
    // 1. Utilities & State
    // -----------------------------------------------------------------------
    const storage = {
        get(key, fallback) {
            try {
                const v = localStorage.getItem(key);
                return v === null ? fallback : v;
            } catch {
                return fallback;
            }
        },
        set(key, val) {
            try {
                localStorage.setItem(key, String(val));
            } catch {}
        },
    };

    const reducedMedia = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");

    function isMotionEnabled() {
        if (reducedMedia && reducedMedia.matches) return false;
        return document.documentElement.getAttribute("data-motion") !== "calm";
    }

    function readThemeRgb() {
        const raw = getComputedStyle(document.documentElement).getPropertyValue("--particle-rgb").trim();
        return raw || "125, 211, 252";
    }

    function readThemePalette() {
        const cs = getComputedStyle(document.documentElement);
        return [
            cs.getPropertyValue("--accent-1").trim() || "#22d3ee",
            cs.getPropertyValue("--accent-2").trim() || "#8b5cf6",
            cs.getPropertyValue("--accent-3").trim() || "#34d399",
            cs.getPropertyValue("--accent-4").trim() || "#fb7185",
        ];
    }

    // -----------------------------------------------------------------------
    // 2. Web Audio Sound Engine (Zero external audio files!)
    // -----------------------------------------------------------------------
    const SoundFX = {
        ctx: null,
        enabled: storage.get("mc_sound_on", "1") !== "0",
        volume: Math.min(1, Math.max(0, Number(storage.get("mc_sound_vol", "65")) / 100)),
        pack: storage.get("mc_sound_pack", "crystal"),
        lastHover: 0,
        lastKey: 0,
        pendingCue: null,

        ensureContext() {
            if (!this.ctx) {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) return null;
                this.ctx = new AudioCtx();
            }
            if (this.ctx.state === "suspended") {
                this.ctx.resume().catch(() => {});
            }
            this.updateStatusPill();
            return this.ctx;
        },

        updateStatusPill() {
            const pill = document.getElementById("audio-status-pill");
            if (!pill) return;
            if (!this.enabled || this.volume === 0) {
                pill.textContent = "Muted";
            } else if (!this.ctx || this.ctx.state === "suspended") {
                pill.textContent = "Tap to arm";
            } else {
                pill.textContent = "Active";
            }
        },

        tone(freq, startOffset, duration, type = "sine", gainScale = 0.25, slideTo = null) {
            if (!this.enabled || this.volume <= 0) return;
            const ctx = this.ensureContext();
            if (!ctx) return;

            const t0 = ctx.currentTime + startOffset;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            const filter = ctx.createBiquadFilter();

            osc.type = type;
            osc.frequency.setValueAtTime(freq, t0);
            if (slideTo) {
                osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t0 + duration);
            }

            filter.type = "lowpass";
            filter.frequency.setValueAtTime(this.pack === "soft" ? 1800 : 4800, t0);

            const peak = Math.max(0.0001, gainScale * this.volume);
            gain.gain.setValueAtTime(0.0001, t0);
            gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.012);
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

            osc.connect(filter);
            filter.connect(gain);
            gain.connect(ctx.destination);

            osc.start(t0);
            osc.stop(t0 + duration + 0.02);
        },

        play(name) {
            if (!this.enabled || this.volume <= 0) return;
            const now = performance.now();
            if (name === "hover") {
                if (now - this.lastHover < 145) return;
                this.lastHover = now;
            }
            if (name === "key") {
                if (now - this.lastKey < 65) return;
                this.lastKey = now;
            }

            const p = this.pack;
            const oscType = p === "cyber" ? "sawtooth" : p === "soft" ? "sine" : "triangle";

            switch (name) {
                case "hover":
                    if (p === "cyber") this.tone(920, 0, 0.045, "sine", 0.045, 1180);
                    else if (p === "soft") this.tone(520, 0, 0.05, "sine", 0.04);
                    else this.tone(1040, 0, 0.055, "sine", 0.04, 1240);
                    break;

                case "click":
                    if (p === "cyber") this.tone(680, 0, 0.065, "triangle", 0.14, 420);
                    else if (p === "soft") this.tone(420, 0, 0.08, "sine", 0.16, 290);
                    else this.tone(760, 0, 0.075, "triangle", 0.12, 920);
                    break;

                case "key": {
                    const jitter = 0.94 + Math.random() * 0.14;
                    if (p === "cyber") this.tone(560 * jitter, 0, 0.032, "square", 0.028);
                    else if (p === "soft") this.tone(300 * jitter, 0, 0.038, "sine", 0.04);
                    else this.tone(660 * jitter, 0, 0.032, "triangle", 0.032);
                    break;
                }

                case "toggle":
                    this.tone(520, 0, 0.06, oscType, 0.1, 780);
                    break;

                case "tab":
                    this.tone(540, 0, 0.06, "sine", 0.11);
                    this.tone(810, 0.035, 0.09, "triangle", 0.09);
                    break;

                case "theme":
                    if (p === "cyber") {
                        this.tone(360, 0, 0.12, "triangle", 0.13, 720);
                        this.tone(720, 0.06, 0.16, "sine", 0.11, 1080);
                    } else if (p === "soft") {
                        this.tone(392, 0, 0.14, "sine", 0.14);
                        this.tone(494, 0.06, 0.16, "sine", 0.12);
                        this.tone(587, 0.12, 0.22, "sine", 0.11);
                    } else {
                        this.tone(523.25, 0, 0.16, "sine", 0.11);
                        this.tone(659.25, 0.055, 0.18, "triangle", 0.1);
                        this.tone(783.99, 0.11, 0.24, "sine", 0.1);
                        this.tone(1046.5, 0.16, 0.30, "sine", 0.075);
                    }
                    break;

                case "sparkle":
                    this.tone(880, 0, 0.09, "sine", 0.09);
                    this.tone(1174.66, 0.05, 0.11, "triangle", 0.08);
                    this.tone(1567.98, 0.1, 0.18, "sine", 0.07);
                    break;

                case "success":
                    this.tone(523.25, 0, 0.16, "sine", 0.14);
                    this.tone(659.25, 0.07, 0.18, "sine", 0.13);
                    this.tone(783.99, 0.14, 0.28, "triangle", 0.12);
                    break;

                case "login":
                    this.tone(392, 0, 0.18, "sine", 0.14);
                    this.tone(523.25, 0.07, 0.2, "triangle", 0.13);
                    this.tone(659.25, 0.14, 0.24, "sine", 0.12);
                    this.tone(783.99, 0.21, 0.34, "sine", 0.12);
                    this.tone(1046.5, 0.28, 0.42, "triangle", 0.09);
                    break;

                case "logout":
                    this.tone(659.25, 0, 0.16, "sine", 0.12);
                    this.tone(523.25, 0.08, 0.18, "sine", 0.11);
                    this.tone(392, 0.16, 0.28, "sine", 0.1);
                    break;

                case "warning":
                    this.tone(440, 0, 0.12, "triangle", 0.12, 392);
                    this.tone(440, 0.14, 0.15, "triangle", 0.1, 370);
                    break;

                case "error":
                    this.tone(311, 0, 0.14, p === "cyber" ? "sawtooth" : "triangle", 0.11, 240);
                    this.tone(246, 0.11, 0.22, "triangle", 0.11, 185);
                    break;

                case "delete":
                    this.tone(420, 0, 0.11, "triangle", 0.13, 190);
                    this.tone(220, 0.06, 0.16, "sine", 0.1, 110);
                    break;

                case "modalOpen":
                    this.tone(360, 0, 0.11, "sine", 0.1, 560);
                    break;

                case "modalClose":
                    this.tone(520, 0, 0.09, "sine", 0.08, 340);
                    break;
            }
        },
    };

    // Unlock audio on first user interaction and replay any queued server cue
    function unlockAudio() {
        const ctx = SoundFX.ensureContext();
        if (ctx && ctx.state === "running" && SoundFX.pendingCue) {
            const cue = SoundFX.pendingCue;
            SoundFX.pendingCue = null;
            SoundFX.play(cue);
        }
    }
    window.addEventListener("pointerdown", unlockAudio, { once: false, passive: true });
    window.addEventListener("keydown", unlockAudio, { once: false, passive: true });

    // -----------------------------------------------------------------------
    // 3. Particle Celebration FX (#fx-canvas)
    // -----------------------------------------------------------------------
    const fxCanvas = document.getElementById("fx-canvas");
    const fxCtx = fxCanvas ? fxCanvas.getContext("2d") : null;
    let fxParticles = [];
    let fxRunning = false;

    function resizeFx() {
        if (!fxCanvas) return;
        fxCanvas.width = window.innerWidth;
        fxCanvas.height = window.innerHeight;
    }
    resizeFx();
    window.addEventListener("resize", resizeFx);

    function burstParticles(x, y, count = 42, spread = 8.5) {
        if (!fxCtx || !isMotionEnabled()) return;
        const colors = readThemePalette();
        for (let i = 0; i < count; i++) {
            const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
            const speed = 2.2 + Math.random() * spread;
            fxParticles.push({
                x,
                y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 2.2,
                size: 3.5 + Math.random() * 4.5,
                color: colors[i % colors.length],
                alpha: 1,
                decay: 0.015 + Math.random() * 0.015,
                rot: Math.random() * Math.PI * 2,
                vRot: (Math.random() - 0.5) * 0.25,
                shape: i % 3 === 0 ? "circle" : "rect",
            });
        }
        if (!fxRunning) {
            fxRunning = true;
            requestAnimationFrame(stepFx);
        }
    }

    function stepFx() {
        if (!fxCtx) return;
        fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
        fxParticles = fxParticles.filter((p) => p.alpha > 0.02);
        for (const p of fxParticles) {
            p.x += p.vx;
            p.y += p.vy;
            p.vy += 0.16;
            p.vx *= 0.985;
            p.rot += p.vRot;
            p.alpha -= p.decay;

            fxCtx.save();
            fxCtx.globalAlpha = Math.max(0, p.alpha);
            fxCtx.translate(p.x, p.y);
            fxCtx.rotate(p.rot);
            fxCtx.fillStyle = p.color;
            if (p.shape === "circle") {
                fxCtx.beginPath();
                fxCtx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
                fxCtx.fill();
            } else {
                fxCtx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
            }
            fxCtx.restore();
        }
        if (fxParticles.length > 0) {
            requestAnimationFrame(stepFx);
        } else {
            fxRunning = false;
            fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
        }
    }

    // -----------------------------------------------------------------------
    // 4. Ambient Interactive Constellation Canvas (#aurora-canvas)
    // -----------------------------------------------------------------------
    const bgCanvas = document.getElementById("aurora-canvas");
    const bgCtx = bgCanvas ? bgCanvas.getContext("2d") : null;
    const pointer = { x: -999, y: -999 };
    let nodes = [];

    function initConstellation() {
        if (!bgCanvas || !bgCtx) return;
        bgCanvas.width = window.innerWidth;
        bgCanvas.height = window.innerHeight;
        const count = Math.min(54, Math.max(24, Math.floor(window.innerWidth / 28)));
        nodes = Array.from({ length: count }, () => ({
            x: Math.random() * bgCanvas.width,
            y: Math.random() * bgCanvas.height,
            vx: (Math.random() - 0.5) * 0.42,
            vy: (Math.random() - 0.5) * 0.42,
            r: 1.4 + Math.random() * 2.1,
        }));
    }

    function drawConstellation() {
        if (!bgCtx || !bgCanvas) return;
        bgCtx.clearRect(0, 0, bgCanvas.width, bgCanvas.height);
        if (!isMotionEnabled()) {
            requestAnimationFrame(drawConstellation);
            return;
        }
        const rgb = readThemeRgb();
        const maxDist = 128;

        for (let i = 0; i < nodes.length; i++) {
            const a = nodes[i];
            a.x += a.vx;
            a.y += a.vy;
            if (a.x < 0 || a.x > bgCanvas.width) a.vx *= -1;
            if (a.y < 0 || a.y > bgCanvas.height) a.vy *= -1;

            // Gentle pointer pull
            const dxp = pointer.x - a.x;
            const dyp = pointer.y - a.y;
            const dp = Math.hypot(dxp, dyp);
            if (dp < 160 && dp > 1) {
                a.x -= (dxp / dp) * 0.45;
                a.y -= (dyp / dp) * 0.45;
            }

            bgCtx.beginPath();
            bgCtx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
            bgCtx.fillStyle = `rgba(${rgb}, 0.48)`;
            bgCtx.fill();

            for (let j = i + 1; j < nodes.length; j++) {
                const b = nodes[j];
                const d = Math.hypot(a.x - b.x, a.y - b.y);
                if (d < maxDist) {
                    const alpha = (1 - d / maxDist) * 0.17;
                    bgCtx.beginPath();
                    bgCtx.moveTo(a.x, a.y);
                    bgCtx.lineTo(b.x, b.y);
                    bgCtx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
                    bgCtx.lineWidth = 1;
                    bgCtx.stroke();
                }
            }
        }
        requestAnimationFrame(drawConstellation);
    }

    initConstellation();
    window.addEventListener("resize", initConstellation);
    window.addEventListener("pointermove", (e) => {
        pointer.x = e.clientX;
        pointer.y = e.clientY;
    }, { passive: true });
    requestAnimationFrame(drawConstellation);

    // -----------------------------------------------------------------------
    // 5. Control Dock: Theme Switcher, Motion Toggle, Sound Settings
    // -----------------------------------------------------------------------
    function applyTheme(theme, triggerFx = false, btnEl = null) {
        document.documentElement.setAttribute("data-theme", theme);
        storage.set("mc_theme", theme);
        document.querySelectorAll("[data-theme-set]").forEach((btn) => {
            btn.classList.toggle("active", btn.getAttribute("data-theme-set") === theme);
        });
        if (triggerFx && btnEl) {
            const rect = btnEl.getBoundingClientRect();
            burstParticles(rect.left + rect.width / 2, rect.top + rect.height / 2, 18, 5.2);
            SoundFX.play("theme");
        }
    }

    const currentTheme = document.documentElement.getAttribute("data-theme") || "aurora";
    applyTheme(currentTheme, false);

    document.querySelectorAll("[data-theme-set]").forEach((btn) => {
        btn.addEventListener("click", () => applyTheme(btn.dataset.themeSet, true, btn));
    });

    // Motion Toggle
    const motionBtn = document.getElementById("motion-toggle");
    const motionLabel = document.getElementById("motion-label");
    function syncMotionUI() {
        const calm = document.documentElement.getAttribute("data-motion") === "calm";
        if (motionBtn) motionBtn.setAttribute("aria-pressed", String(!calm));
        if (motionLabel) motionLabel.textContent = calm ? "Calm" : "Motion";
    }
    syncMotionUI();
    if (motionBtn) {
        motionBtn.addEventListener("click", () => {
            const calm = document.documentElement.getAttribute("data-motion") === "calm";
            const next = calm ? "full" : "calm";
            document.documentElement.setAttribute("data-motion", next);
            storage.set("mc_motion", next);
            syncMotionUI();
            SoundFX.play("toggle");
        });
    }

    // Sound Controls
    const soundBtn = document.getElementById("sound-toggle");
    const soundLabel = document.getElementById("sound-label");
    const soundMenuBtn = document.getElementById("sound-menu-btn");
    const soundPopover = document.getElementById("sound-popover");
    const volSlider = document.getElementById("sound-volume");
    const volPct = document.getElementById("volume-pct");
    const testSoundBtn = document.getElementById("test-sound-btn");

    function syncSoundUI() {
        if (soundBtn) {
            soundBtn.classList.toggle("sound-on", SoundFX.enabled && SoundFX.volume > 0);
            soundBtn.setAttribute("aria-pressed", String(SoundFX.enabled));
        }
        if (soundLabel) soundLabel.textContent = SoundFX.enabled ? "Sound" : "Muted";
        if (volSlider) volSlider.value = String(Math.round(SoundFX.volume * 100));
        if (volPct) volPct.textContent = `${Math.round(SoundFX.volume * 100)}%`;
        document.querySelectorAll(".pack-btn").forEach((b) => {
            b.classList.toggle("active", b.dataset.pack === SoundFX.pack);
        });
        SoundFX.updateStatusPill();
    }
    syncSoundUI();

    if (soundBtn) {
        soundBtn.addEventListener("click", () => {
            SoundFX.enabled = !SoundFX.enabled;
            storage.set("mc_sound_on", SoundFX.enabled ? "1" : "0");
            syncSoundUI();
            if (SoundFX.enabled) SoundFX.play("sparkle");
        });
    }

    if (soundMenuBtn && soundPopover) {
        soundMenuBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            const isHidden = soundPopover.hasAttribute("hidden");
            if (isHidden) {
                soundPopover.removeAttribute("hidden");
                soundMenuBtn.setAttribute("aria-expanded", "true");
                SoundFX.play("modalOpen");
            } else {
                soundPopover.setAttribute("hidden", "");
                soundMenuBtn.setAttribute("aria-expanded", "false");
                SoundFX.play("modalClose");
            }
        });
        document.addEventListener("click", (e) => {
            if (!soundPopover.contains(e.target) && e.target !== soundMenuBtn) {
                soundPopover.setAttribute("hidden", "");
                soundMenuBtn.setAttribute("aria-expanded", "false");
            }
        });
    }

    if (volSlider) {
        volSlider.addEventListener("input", () => {
            SoundFX.volume = Number(volSlider.value) / 100;
            if (SoundFX.volume > 0 && !SoundFX.enabled) SoundFX.enabled = true;
            storage.set("mc_sound_vol", volSlider.value);
            storage.set("mc_sound_on", SoundFX.enabled ? "1" : "0");
            syncSoundUI();
        });
        volSlider.addEventListener("change", () => SoundFX.play("click"));
    }

    document.querySelectorAll(".pack-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            SoundFX.pack = btn.dataset.pack;
            storage.set("mc_sound_pack", SoundFX.pack);
            syncSoundUI();
            SoundFX.play("theme");
        });
    });

    if (testSoundBtn) {
        testSoundBtn.addEventListener("click", () => {
            SoundFX.enabled = true;
            if (SoundFX.volume < 0.2) SoundFX.volume = 0.65;
            syncSoundUI();
            SoundFX.play("login");
            const r = testSoundBtn.getBoundingClientRect();
            burstParticles(r.left + r.width / 2, r.top + r.height / 2, 22, 5.5);
        });
    }

    // -----------------------------------------------------------------------
    // 6. Global Interaction Sounds, Ripples, & Specular Tilt
    // -----------------------------------------------------------------------
    document.addEventListener("pointerenter", (e) => {
        const target = e.target.closest("button, a.btn, .ws-tab, .filter-pill, .theme-dot, .auth-tab");
        if (target) SoundFX.play("hover");
    }, true);

    document.addEventListener("click", (e) => {
        const el = e.target.closest("button, a.btn, .ws-tab, .filter-pill");
        if (!el) return;

        // Play contextual sound (skip sound toggle/theme buttons which trigger their own)
        if (el.id !== "sound-toggle" && el.id !== "sound-menu-btn" && !el.dataset.themeSet && !el.classList.contains("pack-btn") && el.id !== "test-sound-btn") {
            const cue = el.dataset.sfx || "click";
            SoundFX.play(cue);
        }

        // Tactile Ripple
        if (isMotionEnabled() && (el.classList.contains("btn") || el.classList.contains("ws-tab"))) {
            const rect = el.getBoundingClientRect();
            const ripple = document.createElement("span");
            const size = Math.max(rect.width, rect.height);
            ripple.className = "ripple";
            ripple.style.width = ripple.style.height = `${size}px`;
            ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
            ripple.style.top = `${e.clientY - rect.top - size / 2}px`;
            el.appendChild(ripple);
            ripple.addEventListener("animationend", () => ripple.remove());
        }
    });

    // Subtle soft key sounds in text inputs
    document.addEventListener("keydown", (e) => {
        if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) {
            if (e.key.length === 1 || e.key === "Backspace") {
                SoundFX.play("key");
            }
        }
    });

    // Specular 3D Tilt Cards
    document.querySelectorAll(".tilt-card").forEach((card) => {
        card.addEventListener("pointermove", (e) => {
            if (!isMotionEnabled() || window.innerWidth < 768) return;
            const r = card.getBoundingClientRect();
            const x = e.clientX - r.left;
            const y = e.clientY - r.top;
            card.style.setProperty("--mx", `${x}px`);
            card.style.setProperty("--my", `${y}px`);
            const rx = ((y / r.height) - 0.5) * -4.2;
            const ry = ((x / r.width) - 0.5) * 4.2;
            card.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-1px)`;
        });
        card.addEventListener("pointerleave", () => {
            card.style.transform = "";
        });
    });

    // Smooth Exit Transition between Login <-> Register
    document.querySelectorAll("[data-transition-link]").forEach((link) => {
        link.addEventListener("click", (e) => {
            if (!isMotionEnabled() || e.metaKey || e.ctrlKey || e.shiftKey) return;
            const href = link.getAttribute("href");
            if (!href || href === window.location.pathname) return;
            e.preventDefault();
            document.body.classList.add("page-leaving");
            setTimeout(() => { window.location.href = href; }, 190);
        });
    });

    // Form submit loading feedback
    document.querySelectorAll("[data-sound-form]").forEach((form) => {
        form.addEventListener("submit", () => {
            const btn = form.querySelector('button[type="submit"]');
            if (btn) btn.classList.add("is-loading");
        });
    });

    // -----------------------------------------------------------------------
    // 7. Toasts Auto-Dismiss & Server Sound / Celebration Cues
    // -----------------------------------------------------------------------
    document.querySelectorAll(".toast").forEach((toast, idx) => {
        const closeBtn = toast.querySelector(".toast-close");
        let timer = setTimeout(() => dismissToast(toast), 5200 + idx * 500);
        toast.addEventListener("pointerenter", () => clearTimeout(timer));
        toast.addEventListener("pointerleave", () => {
            timer = setTimeout(() => dismissToast(toast), 2400);
        });
        if (closeBtn) {
            closeBtn.addEventListener("click", () => {
                clearTimeout(timer);
                dismissToast(toast);
            });
        }
    });

    function dismissToast(toast) {
        if (!toast || toast.classList.contains("is-hiding")) return;
        toast.classList.add("is-hiding");
        setTimeout(() => toast.remove(), 300);
    }

    const serverCue = document.body.dataset.soundCue;
    const celebrate = document.body.dataset.celebrate;
    if (serverCue) {
        SoundFX.ensureContext();
        if (SoundFX.ctx && SoundFX.ctx.state === "running") {
            setTimeout(() => SoundFX.play(serverCue), 140);
        } else {
            SoundFX.pendingCue = serverCue;
        }
    }
    if (celebrate && isMotionEnabled()) {
        setTimeout(() => {
            burstParticles(window.innerWidth * 0.5, window.innerHeight * 0.24, 52, 9.5);
        }, 260);
    }

    // -----------------------------------------------------------------------
    // 8. Auth Helpers: Password Toggle, Demo Auto-fill, Strength, Username Check
    // -----------------------------------------------------------------------
    document.querySelectorAll(".pw-toggle").forEach((btn) => {
        btn.addEventListener("click", () => {
            const input = document.getElementById(btn.dataset.target);
            if (!input) return;
            const reveal = input.type === "password";
            input.type = reveal ? "text" : "password";
            btn.querySelector(".eye-open").toggleAttribute("hidden", reveal);
            btn.querySelector(".eye-closed").toggleAttribute("hidden", !reveal);
            btn.setAttribute("aria-label", reveal ? "Hide password" : "Show password");
            SoundFX.play("toggle");
        });
    });

    // Demo Auto-fill with animated typing
    const demoBtn = document.getElementById("fill-demo-btn");
    if (demoBtn) {
        demoBtn.addEventListener("click", () => {
            const uInput = document.getElementById("login-username");
            const pInput = document.getElementById("login-password");
            if (!uInput || !pInput) return;
            const uVal = demoBtn.dataset.user || "demo";
            const pVal = demoBtn.dataset.pass || "Demo@1234";
            uInput.value = "";
            pInput.value = "";
            let i = 0;
            const typeUser = setInterval(() => {
                uInput.value += uVal[i++];
                SoundFX.play("key");
                if (i >= uVal.length) {
                    clearInterval(typeUser);
                    let j = 0;
                    const typePass = setInterval(() => {
                        pInput.value += pVal[j++];
                        SoundFX.play("key");
                        if (j >= pVal.length) {
                            clearInterval(typePass);
                            const r = demoBtn.getBoundingClientRect();
                            burstParticles(r.left + r.width / 2, r.top, 20, 4.5);
                        }
                    }, 35);
                }
            }, 42);
        });
    }

    // Live Username Availability Check
    const regUser = document.getElementById("reg-username");
    const userHint = document.getElementById("username-status");
    let checkTimer = null;
    if (regUser && userHint) {
        regUser.addEventListener("input", () => {
            clearTimeout(checkTimer);
            const val = regUser.value.trim();
            if (!val) {
                userHint.textContent = "3-32 chars: letters, numbers, ., _, -";
                userHint.className = "field-hint";
                return;
            }
            userHint.textContent = "Checking availability...";
            userHint.className = "field-hint";
            checkTimer = setTimeout(async () => {
                try {
                    const res = await fetch(`/api/check-username?username=${encodeURIComponent(val)}`);
                    const data = await res.json();
                    userHint.textContent = data.message;
                    userHint.className = `field-hint ${data.available ? "ok" : "bad"}`;
                    if (data.valid) SoundFX.play(data.available ? "toggle" : "warning");
                } catch {}
            }, 320);
        });
    }

    // Password Strength Meter
    const regPw = document.getElementById("reg-password");
    const strengthFill = document.getElementById("strength-fill");
    const strengthLabel = document.getElementById("strength-label");
    const strengthScore = document.getElementById("strength-score");
    let lastScore = 0;

    if (regPw && strengthFill && strengthLabel && strengthScore) {
        const labels = ["Enter a password", "Very Weak", "Weak", "Fair", "Strong", "Rock Solid!"];
        const colors = [
            "#94a3b8",
            "#fb7185",
            "#f97316",
            "#fbbf24",
            "#22d3ee",
            "#34d399",
        ];

        regPw.addEventListener("input", () => {
            const val = regPw.value;
            const rules = {
                len: val.length >= 8,
                upper: /[A-Z]/.test(val),
                lower: /[a-z]/.test(val),
                num: /[0-9]/.test(val),
                sym: /[^A-Za-z0-9]/.test(val),
            };
            let score = 0;
            Object.entries(rules).forEach(([k, met]) => {
                if (met) score++;
                const li = document.querySelector(`#pw-rules li[data-rule="${k}"]`);
                if (li) li.classList.toggle("met", met);
            });
            strengthFill.style.width = `${(score / 5) * 100}%`;
            strengthFill.style.background = colors[score];
            strengthLabel.textContent = val ? labels[score] : labels[0];
            strengthScore.textContent = `${score}/5`;
            if (score === 5 && lastScore < 5) {
                SoundFX.play("sparkle");
            }
            lastScore = score;
            updateConfirmMatch();
        });
    }

    const regConfirm = document.getElementById("reg-confirm");
    const confirmHint = document.getElementById("confirm-status");
    function updateConfirmMatch() {
        if (!regConfirm || !regPw || !confirmHint) return;
        if (!regConfirm.value) {
            confirmHint.textContent = "";
            confirmHint.className = "field-hint";
            return;
        }
        const match = regConfirm.value === regPw.value;
        confirmHint.textContent = match ? "Passwords match!" : "Passwords do not match yet.";
        confirmHint.className = `field-hint ${match ? "ok" : "bad"}`;
    }
    if (regConfirm) regConfirm.addEventListener("input", updateConfirmMatch);

    // -----------------------------------------------------------------------
    // 9. Dashboard: Count-Up KPIs, Sliding Tabs, Timer & Delete Modal
    // -----------------------------------------------------------------------
    document.querySelectorAll("[data-countup]").forEach((el) => {
        const target = parseInt(el.dataset.countup, 10) || 0;
        if (!isMotionEnabled() || target === 0) {
            el.textContent = String(target);
            return;
        }
        const start = performance.now();
        const duration = 750;
        function tick(now) {
            const p = Math.min(1, (now - start) / duration);
            const eased = 1 - Math.pow(1 - p, 3);
            el.textContent = String(Math.round(target * eased));
            if (p < 1) requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
    });

    // Sliding Workspace Tab Bar
    const wsTabs = Array.from(document.querySelectorAll(".ws-tab"));
    const wsIndicator = document.querySelector(".ws-tab-indicator");
    function positionIndicator(activeTab) {
        if (!activeTab || !wsIndicator) return;
        wsIndicator.style.width = `${activeTab.offsetWidth}px`;
        wsIndicator.style.transform = `translateX(${activeTab.offsetLeft - 6}px)`;
    }

    if (wsTabs.length && wsIndicator) {
        const initActive = document.querySelector(".ws-tab.active") || wsTabs[0];
        requestAnimationFrame(() => positionIndicator(initActive));
        window.addEventListener("resize", () => {
            positionIndicator(document.querySelector(".ws-tab.active"));
        });

        wsTabs.forEach((tab) => {
            tab.addEventListener("click", () => {
                const name = tab.dataset.tab;
                wsTabs.forEach((t) => {
                    t.classList.toggle("active", t === tab);
                    t.setAttribute("aria-selected", String(t === tab));
                });
                document.querySelectorAll(".tab-panel").forEach((panel) => {
                    panel.classList.toggle("active", panel.id === `panel-${name}`);
                });
                positionIndicator(tab);
                const url = new URL(window.location.href);
                url.searchParams.set("tab", name);
                window.history.replaceState({}, "", url);
            });
        });
    }

    // Session Elapsed Timer
    const timerEl = document.getElementById("session-timer");
    if (timerEl) {
        let secs = 0;
        setInterval(() => {
            secs++;
            const m = String(Math.floor(secs / 60)).padStart(2, "0");
            const s = String(secs % 60).padStart(2, "0");
            timerEl.textContent = `${m}:${s}`;
        }, 1000);
    }

    // Animated Delete Confirmation Modal
    const deleteModal = document.getElementById("delete-modal");
    const deleteName = document.getElementById("delete-member-name");
    const deleteForm = document.getElementById("delete-confirm-form");
    const cancelDelete = document.getElementById("cancel-delete-btn");

    function closeDeleteModal() {
        if (!deleteModal) return;
        deleteModal.setAttribute("hidden", "");
        deleteModal.setAttribute("aria-hidden", "true");
        SoundFX.play("modalClose");
    }

    document.querySelectorAll(".delete-trigger").forEach((btn) => {
        btn.addEventListener("click", () => {
            if (!deleteModal || !deleteForm || !deleteName) return;
            deleteForm.setAttribute("action", btn.dataset.deleteUrl);
            deleteName.textContent = btn.dataset.memberName || "this member";
            deleteModal.removeAttribute("hidden");
            deleteModal.setAttribute("aria-hidden", "false");
            SoundFX.play("modalOpen");
        });
    });

    if (cancelDelete) cancelDelete.addEventListener("click", closeDeleteModal);
    if (deleteModal) {
        deleteModal.addEventListener("click", (e) => {
            if (e.target === deleteModal) closeDeleteModal();
        });
    }
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && deleteModal && !deleteModal.hasAttribute("hidden")) {
            closeDeleteModal();
        }
    });
})();
