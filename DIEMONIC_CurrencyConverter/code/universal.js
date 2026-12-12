(function () {
    const COLOR_OF_UNDERLINE = "rgba(255, 0, 119, 0.19)";
    const TEST_RATES_ERROR_POPUP = false;

    const APP = {
        defaultTtlMinutes: 180,
        minTtlMinutes: 1,
        maxTtlMinutes: 600
    };

    // тут можно вводить дополнмтельные обозначения приставок и суффиксов валют, которые будут распознаваться в тексте
    const TOKEN_TO_CODE = {
        "a$": "AUD",
        "aud": "AUD",
        "azn": "AZN",
        "bhd": "BHD",
        "r$": "BRL",
        "brl": "BRL",
        "c$": "CAD",
        "cad": "CAD",
        "chf": "CHF",
        "cny": "CNY",
        "\u5143": "CNY",
        "\u044e\u0430\u043d\u044c": "CNY",
        "\u044e\u0430\u043d\u044f": "CNY",
        "\u044e\u0430\u043d\u0435\u0439": "CNY",
        "k\u010d": "CZK",
        "czk": "CZK",
        "dkk": "DKK",
        "kr": "DKK",
        "eur": "EUR",
        "\u20ac": "EUR",
        "gbp": "GBP",
        "\u00a3": "GBP",
        "gel": "GEL",
        "hk$": "HKD",
        "hkd": "HKD",
        "ft": "HUF",
        "huf": "HUF",
        "inr": "INR",
        "\u20b9": "INR",
        "jpy": "JPY",
        "\u00a5": "JPY",
        "kzt": "KZT",
        "\u20b8": "KZT",
        "krw": "KRW",
        "\u20a9": "KRW",
        "nz$": "NZD",
        "nzd": "NZD",
        "pln": "PLN",
        "z\u0142": "PLN",
        "qar": "QAR",
        "ron": "RON",
        "sar": "SAR",
        "s$": "SGD",
        "sgd": "SGD",
        "sek": "SEK",
        "thb": "THB",
        "\u0e3f": "THB",
        "tjs": "TJS",
        "tmt": "TMT",
        "try": "TRY",
        "\u20ba": "TRY",
        "uah": "UAH",
        "\u20b4": "UAH",
        "usd": "USD",
        "$": "USD",
        "vnd": "VND",
        "\u20ab": "VND",
        "zar": "ZAR",
        "rub": "RUB",
        "rur": "RUB",
        "\u20bd": "RUB",
        "\u0440\u0443\u0431": "RUB",
        "\u0440\u0443\u0431.": "RUB",
        "доллар": "USD",
        "долларов": "USD",
        "доллара": "USD",
        "доллару": "USD",
        "долларом": "USD",
        "долар": "USD",
        "доларов": "USD",
        "долара": "USD",
        "долару": "USD",
        "доларом": "USD",
        "бакс": "USD",
        "баксов": "USD",
        "вечнозеленых": "USD",
        "вечнозелёных": "USD",
        "\u0434\u043e\u043b\u043b\u0430\u0440": "USD",
        "\u0434\u043e\u043b\u043b\u0430\u0440\u0430": "USD",
        "\u0434\u043e\u043b\u043b\u0430\u0440\u043e\u0432": "USD",
        "\u0434\u043e\u043b\u043b\u0430\u0440\u0443": "USD",
        "\u0434\u043e\u043b\u043b\u0430\u0440\u043e\u043c": "USD",
        "\u0431\u0430\u043a\u0441": "USD",
        "\u0431\u0430\u043a\u0441\u0430": "USD",
        "\u0431\u0430\u043a\u0441\u043e\u0432": "USD",
        "\u0431\u0430\u043a\u0438\u043d\u0441\u043a\u0438\u0445": "USD",
        "тенге": "KZT", "\u0442\u0435\u043d\u0433\u0435": "KZT"
    };

    const TOKENS = Object.keys(TOKEN_TO_CODE).sort((a, b) => b.length - a.length);
    const TOKEN_ALTERNATION = TOKENS.map(escapeRegExp).join("|");
    const TOKEN_GROUP = `(?:${TOKEN_ALTERNATION})`;

    function sendMessage(message) {
        return new Promise((resolve) => {
            chrome.runtime.sendMessage(message, (response) => {
                if (chrome.runtime.lastError) {
                    resolve({ ok: false, error: chrome.runtime.lastError.message });
                    return;
                }
                resolve(response || { ok: false, error: "No response" });
            });
        });
    }

    function parseNumber(raw) {
        const compact = String(raw || "").replace(/\u00a0/g, " ").replace(/\s+/g, "");
        if (!compact) {
            return null;
        }

        const commaCount = (compact.match(/,/g) || []).length;
        const dotCount = (compact.match(/\./g) || []).length;
        let normalized = compact;

        if (commaCount && dotCount) {
            const lastComma = compact.lastIndexOf(",");
            const lastDot = compact.lastIndexOf(".");
            const decimalSeparator = lastComma > lastDot ? "," : ".";
            const otherSeparator = decimalSeparator === "," ? "." : ",";
            normalized = compact.split(otherSeparator).join("");
            normalized = normalized.replace(decimalSeparator, ".");
        } else if (commaCount) {
            if (commaCount === 1 && /,\d{1,2}$/.test(compact)) {
                normalized = compact.replace(",", ".");
            } else {
                normalized = compact.split(",").join("");
            }
        } else if (dotCount) {
            if (!(dotCount === 1 && /\.\d{1,2}$/.test(compact))) {
                normalized = compact.split(".").join("");
            }
        }

        const value = Number(normalized);
        return Number.isFinite(value) ? value : null;
    }

    function formatAmount(value, suffix) {
        const fixed = Number(value).toFixed(2);
        const parts = fixed.split(".");
        const integer = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, " ");
        const fraction = parts[1] === "00" ? "" : `,${parts[1]}`;
        return `${integer}${fraction} ${suffix}`;
    }

    function formatAmountHtml(value, suffix) {
        const fixed = Number(value).toFixed(2);
        const parts = fixed.split(".");
        const integer = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, " ");
        const fraction = parts[1] === "00" ? "" : `,${parts[1]}`;
        const fractionHtml = fraction ? `<span class="dc-fraction">${fraction}</span>` : "";
        return `${integer}${fractionHtml} ${suffix}`;
    }

    function escapeRegExp(value) {
        return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }

    function parsePriceCandidate(candidate) {
        const text = String(candidate || "").trim();
        if (!text || !/\d/.test(text)) {
            return null;
        }

        for (const token of TOKENS) {
            const code = TOKEN_TO_CODE[token];
            const escaped = escapeRegExp(token);
            const prefixPattern = new RegExp(`^${escaped}\\s*([\\d\\s\\u00a0.,]+)$`, "i");
            const suffixPattern = new RegExp(`^([\\d\\s\\u00a0.,]+)\\s*${escaped}$`, "i");

            const prefixMatch = text.match(prefixPattern);
            if (prefixMatch) {
                const amount = parseNumber(prefixMatch[1]);
                if (amount && amount > 0) {
                    return { amount, code, raw: text };
                }
            }

            const suffixMatch = text.match(suffixPattern);
            if (suffixMatch) {
                const amount = parseNumber(suffixMatch[1]);
                if (amount && amount > 0) {
                    return { amount, code, raw: text };
                }
            }
        }

        return null;
    }

    // Compiled once: building this big alternation on every call was a noticeable part of each scan.
    const PRICE_PATTERN = new RegExp(`(${TOKEN_GROUP}\\s*[\\d][\\d\\s\\u00a0.,]*|[\\d][\\d\\s\\u00a0.,]*\\s*${TOKEN_GROUP})`, "gi");
    const HAS_DIGIT = /\d/;

    function extractPriceParts(text) {
        const compact = String(text || "").replace(/\u00a0/g, " ");
        const matches = [];
        const pattern = PRICE_PATTERN;
        pattern.lastIndex = 0;

        let hit;
        while ((hit = pattern.exec(compact)) !== null) {
            matches.push({
                value: hit[0],
                start: hit.index,
                end: hit.index + hit[0].length
            });
        }

        // Ranges like "2 000 до 3 000 $" / "100 - 200 EUR": the first number has no currency of
        // its own, so it inherits the one from the number that follows the separator.
        const rangeMatches = [];
        matches.forEach((match) => {
            if (!/^\d/.test(match.value)) {
                return;
            }
            const tokenPart = match.value.replace(/^[\d\s.,]+/, "");
            const before = compact.slice(0, match.start);
            const rangeHit = before.match(/(\d[\d\s.,]*?)\s*(?:до|to|[-–—])\s*$/i);
            if (!rangeHit) {
                return;
            }
            const numberText = rangeHit[1];
            const numberStart = before.length - rangeHit[0].length;
            rangeMatches.push({
                value: `${numberText.trim()} ${tokenPart}`,
                start: numberStart,
                end: numberStart + numberText.length
            });
        });

        if (rangeMatches.length) {
            matches.push(...rangeMatches);
            matches.sort((a, b) => a.start - b.start);
        }

        return matches;
    }

    // Ancestors (or the element itself) whose text is never converted.
    const SKIP_TEXT_SELECTOR = "script,style,textarea,code,pre,noscript,.dc-price-target,[data-ext-converted],[data-ext-price-mem],.a-price";
    const SKIP_ELEMENT_SELECTOR = "script,style,textarea,code,pre,noscript,.dc-price-target,[data-ext-converted],[data-ext-price-mem],.a-price,.a-offscreen";

    function isElementVisible(element) {
        if (!element || !element.isConnected) {
            return false;
        }
        if (element.closest("[hidden], [aria-hidden='true']")) {
            return false;
        }
        const style = window.getComputedStyle(element);
        if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") {
            return false;
        }
        return element.getClientRects().length > 0;
    }

    function isTextNodeVisible(node) {
        if (!node || node.nodeType !== Node.TEXT_NODE || !node.parentElement) {
            return false;
        }
        if (!/\S/.test(node.textContent || "")) {
            return false;
        }
        if (!isElementVisible(node.parentElement)) {
            return false;
        }

        const range = document.createRange();
        range.selectNodeContents(node);
        const visible = range.getClientRects().length > 0;
        return visible;
    }

    function buildTooltip() {
        if (!document.getElementById("dc-tooltip-style")) {
            const style = document.createElement("style");
            style.id = "dc-tooltip-style";
            style.textContent = ".dc-price-tooltip .dc-fraction{color:#6d6d6d;}";
            document.documentElement.appendChild(style);
        }

        const tooltip = document.createElement("div");
        tooltip.className = "dc-price-tooltip";
        tooltip.style.position = "fixed";
        tooltip.style.zIndex = "2147483647";
        tooltip.style.pointerEvents = "none";
        tooltip.style.padding = "8px 10px";
        tooltip.style.borderRadius = "10px";
        tooltip.style.background = "rgba(26, 26, 26, 1)";
        tooltip.style.color = "#ececec";
        tooltip.style.border = "1px solid rgba(217, 70, 131, 0.35)";
        tooltip.style.boxShadow = "0 14px 30px rgba(0, 0, 0, 0.35)";
        tooltip.style.font = "600 14px/1.35 Segoe UI, Tahoma, sans-serif";
        tooltip.style.lineHeight = "1.7";
        tooltip.style.display = "none";
        document.documentElement.appendChild(tooltip);
        return tooltip;
    }

    function showRatesErrorPopup(errorText) {
        const existing = document.getElementById("dc-rates-error-popup");
        if (existing) {
            existing.remove();
        }

        if (!document.getElementById("dc-rates-error-popup-style")) {
            const style = document.createElement("style");
            style.id = "dc-rates-error-popup-style";
            style.textContent = [
                ".dc-rates-error-popup{position:fixed;left:16px;bottom:16px;z-index:2147483647;max-width:min(520px,calc(100vw - 32px));background:#1b1014;color:#ffdce8;border:1px solid rgba(255,109,162,.48);border-radius:12px;box-shadow:0 16px 34px rgba(0,0,0,.45);padding:12px 38px 12px 12px;font:600 13px/1.45 Segoe UI,Tahoma,sans-serif;}",
                ".dc-rates-error-close{position:absolute;right:8px;top:6px;border:none;background:transparent;color:#ff9fc6;cursor:pointer;font:700 18px/1 Segoe UI,Tahoma,sans-serif;padding:2px 6px;}",
                ".dc-rates-error-close:hover{color:#ffd9e9;}"
            ].join("");
            document.documentElement.appendChild(style);
        }

        const popup = document.createElement("div");
        popup.id = "dc-rates-error-popup";
        popup.className = "dc-rates-error-popup";

        const close = document.createElement("button");
        close.type = "button";
        close.className = "dc-rates-error-close";
        close.setAttribute("aria-label", "Close notification");
        close.textContent = "\u00d7";

        const text = document.createElement("div");
        text.textContent = `Ошибка загрузки курсов валют: ${errorText}`;

        close.addEventListener("click", () => popup.remove());
        popup.appendChild(close);
        popup.appendChild(text);
        document.documentElement.appendChild(popup);

        window.setTimeout(() => {
            popup.remove();
        }, 15000);
    }

    function showTooltip(tooltip, targetRect, html) {
        tooltip.innerHTML = html;
        tooltip.style.display = "block";

        const spacing = 8;
        const tipRect = tooltip.getBoundingClientRect();
        const showAbove = targetRect.top > tipRect.height + spacing + 4;
        const top = showAbove
            ? targetRect.top - tipRect.height - spacing
            : targetRect.bottom + spacing;

        const desiredLeft = targetRect.left + targetRect.width / 2 - tipRect.width / 2;
        const maxLeft = Math.max(4, window.innerWidth - tipRect.width - 4);
        const left = Math.max(4, Math.min(desiredLeft, maxLeft));

        tooltip.style.top = `${Math.max(4, top)}px`;
        tooltip.style.left = `${left}px`;
    }

    function hideTooltip(tooltip) {
        tooltip.style.display = "none";
    }

    function createConversionText(parsed, rates) {
        if (!parsed || !rates || !rates[parsed.code]) {
            return null;
        }

        if (parsed.code === "RUB") {
            return null;
        }

        const rub = parsed.amount * rates[parsed.code];
        if (!Number.isFinite(rub)) {
            return null;
        }

        if (parsed.code === "USD") {
            return formatAmountHtml(rub, "\u0440\u0443\u0431.");
        }

        if (!rates.USD) {
            return formatAmountHtml(rub, "\u0440\u0443\u0431.");
        }

        const usd = rub / rates.USD;
        return `${formatAmountHtml(rub, "\u0440\u0443\u0431.")}\n${formatAmountHtml(usd, "$")}`;
    }

    async function initUniversalContent() {
        const ratesBundle = await sendMessage({ type: "rates:get" });
        if (TEST_RATES_ERROR_POPUP) {
            showRatesErrorPopup("This popup is running in test mode");
        }

        if (!TEST_RATES_ERROR_POPUP && ratesBundle && ratesBundle.warningError) {
            showRatesErrorPopup(ratesBundle.warningError);
        }

        if (!ratesBundle || !ratesBundle.ok || !ratesBundle.rates) {
            if (!TEST_RATES_ERROR_POPUP) {
                const message = ratesBundle && ratesBundle.error ? ratesBundle.error : "Unknown rates loading error";
                showRatesErrorPopup(message);
            }
            return;
        }

        if (!document.body) {
            return;
        }

        const tooltip = buildTooltip();
        const processed = new WeakSet();
        const spanData = new WeakMap();

        if (!document.getElementById("dc-target-style")) {
            const style = document.createElement("style");
            style.id = "dc-target-style";
            style.textContent = `.dc-price-target{cursor:help !important;text-decoration:underline dotted ${COLOR_OF_UNDERLINE} !important;text-underline-offset:2px !important;}`;
            document.documentElement.appendChild(style);
        }

        function bindSpan(span, parsed) {
            if (processed.has(span)) {
                return;
            }
            processed.add(span);
            spanCount++;

            spanData.set(span, parsed);
        }

        let spanCount = 0;

        // One delegated listener instead of per-span mouseenter: on sites like Amazon the price
        // can be covered by transparent link/overlay layers, so the span never becomes the event
        // target. elementsFromPoint() sees through such layers.
        let activeSpan = null;
        function findPriceSpanAt(event) {
            const direct = event.target && event.target.closest ? event.target.closest(".dc-price-target") : null;
            if (direct) {
                return direct;
            }
            const stack = document.elementsFromPoint(event.clientX, event.clientY);
            for (const el of stack) {
                if (el.classList && el.classList.contains("dc-price-target")) {
                    return el;
                }
            }
            return null;
        }

        // mousemove fires far more often than frames are drawn, and elementsFromPoint() forces a
        // hit test of the whole page - so handle at most one move per frame, and none at all while
        // the page has no converted prices yet.
        let pendingMove = null;
        document.addEventListener("mousemove", (event) => {
            if (!spanCount && !activeSpan) {
                return;
            }
            if (pendingMove) {
                pendingMove = event;
                return;
            }
            pendingMove = event;
            requestAnimationFrame(() => {
                const last = pendingMove;
                pendingMove = null;
                handleMove(last);
            });
        }, { passive: true, capture: true });

        function handleMove(event) {
            const span = findPriceSpanAt(event);
            if (span === activeSpan) {
                return;
            }
            activeSpan = span;
            if (!span || !spanData.has(span)) {
                hideTooltip(tooltip);
                return;
            }
            const text = createConversionText(spanData.get(span), ratesBundle.rates);
            if (!text) {
                hideTooltip(tooltip);
                return;
            }
            showTooltip(tooltip, span.getBoundingClientRect(), text.replace(/\n/g, "<br>"));
        }

        document.addEventListener("mouseleave", () => {
            activeSpan = null;
            hideTooltip(tooltip);
        });

        function scan(root) {
            const walker = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT);
            const changes = [];
            let node;
            while ((node = walker.nextNode())) {
                // Cheapest checks first. The visibility check reads layout (getComputedStyle,
                // getClientRects) and so forces the browser to recalculate it - doing that for
                // every text node on the page is what made scrolling on busy pages (Steam) lag.
                // Now it only runs for text that actually looks like a foreign-currency price.
                const text = node.nodeValue;
                if (!text || text.length > 2000 || !HAS_DIGIT.test(text)) {
                    continue;
                }
                const parent = node.parentElement;
                if (!parent || parent.closest(SKIP_TEXT_SELECTOR)) {
                    continue;
                }

                const parts = extractPriceParts(text);
                if (!parts.length) {
                    continue;
                }

                const parsedParts = parts
                    .map((part) => ({ part, parsed: parsePriceCandidate(part.value) }))
                    .filter((item) => item.parsed && item.parsed.code !== "RUB");
                if (!parsedParts.length) {
                    continue;
                }

                if (!isTextNodeVisible(node)) {
                    rememberHidden(node);
                    continue;
                }
                changes.push({ node, parsedParts });
            }

            changes.forEach(({ node, parsedParts }) => {
                const source = node.textContent;
                if (!source || !node.parentNode) {
                    return;
                }

                const frag = document.createDocumentFragment();
                let cursor = 0;

                parsedParts.forEach(({ part, parsed }) => {
                    if (part.start < cursor) {
                        return;
                    }
                    const before = source.slice(cursor, part.start);
                    const target = source.slice(part.start, part.end);
                    if (before) {
                        frag.appendChild(document.createTextNode(before));
                    }

                    const span = document.createElement("span");
                    span.className = "dc-price-target";
                    span.textContent = target;
                    span.style.cursor = "help";
                    span.style.textDecoration = `underline dotted ${COLOR_OF_UNDERLINE}`;
                    span.style.textUnderlineOffset = "2px";
                    span.tabIndex = -1;
                    bindSpan(span, parsed);
                    frag.appendChild(span);

                    cursor = part.end;
                });

                const rest = source.slice(cursor);
                if (rest) {
                    frag.appendChild(document.createTextNode(rest));
                }

                node.parentNode.replaceChild(frag, node);
            });

            scanAmazonPrices(root);
            scanElementLevel(root);
        }

        // Walks a container's descendant Text nodes in document order and records the offset
        // range each one occupies within the container's flattened textContent - the same
        // concatenation textContent itself uses (Comment nodes contribute nothing, exactly like
        // textContent), so offsets found via extractPriceParts(container.textContent) line up
        // with this exactly.
        function collectTextSegments(container) {
            const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
            const segments = [];
            let offset = 0;
            let node;
            while ((node = walker.nextNode())) {
                const value = node.nodeValue || "";
                segments.push({ node, start: offset, end: offset + value.length });
                offset += value.length;
            }
            return segments;
        }

        function locateOffset(segments, offset) {
            for (const segment of segments) {
                if (offset >= segment.start && offset <= segment.end) {
                    return { node: segment.node, localOffset: offset - segment.start };
                }
            }
            return null;
        }

        // Wraps only the matched price substring in a new span, even when it's spread across
        // several sibling text nodes (e.g. split up by "<!-- -->" hydration comments) - instead
        // of styling/binding the whole surrounding phrase, which would make the entire sentence
        // hoverable rather than just the price itself.
        function createPriceSpan(parsed) {
            const span = document.createElement("span");
            span.className = "dc-price-target";
            span.style.setProperty("cursor", "help", "important");
            span.style.setProperty("text-decoration", `underline dotted ${COLOR_OF_UNDERLINE}`, "important");
            span.style.setProperty("text-underline-offset", "2px", "important");
            span.tabIndex = -1;
            bindSpan(span, parsed);
            return span;
        }

        // Wraps every text node (or the part of it) that falls inside [start, end) in its own
        // span. Each text node is wrapped separately - instead of one Range.surroundContents()
        // call - because the price is often spread over sibling elements (e.g.
        // "<data>3 000</data> <data>$</data>" on hh.ru), and surroundContents() throws when the
        // range partially selects such an element.
        function wrapMatchRange(segments, part, parsed) {
            let wrapped = false;
            // Reverse order so splitting a node never shifts the nodes still to be processed.
            for (let i = segments.length - 1; i >= 0; i--) {
                const segment = segments[i];
                const from = Math.max(part.start, segment.start) - segment.start;
                const to = Math.min(part.end, segment.end) - segment.start;
                if (to <= from || !segment.node.parentNode) {
                    continue;
                }

                let target = segment.node;
                if (to < target.nodeValue.length) {
                    target.splitText(to);
                }
                if (from > 0) {
                    target = target.splitText(from);
                }

                const span = createPriceSpan(parsed);
                target.parentNode.replaceChild(span, target);
                span.appendChild(target);
                wrapped = true;
            }
            return wrapped;
        }

        // Amazon renders a price twice: a visually hidden ".a-offscreen" copy with the clean full
        // text ("$777.00") and a visible, aria-hidden copy split into symbol / whole / decimal /
        // fraction pieces. The generic scans can't pair them up, so read the clean text and attach
        // the tooltip to the visible pieces.
        function scanAmazonPrices(root) {
            const container = root && root.nodeType === Node.ELEMENT_NODE ? root : document.body;
            if (!container || !container.querySelectorAll) {
                return;
            }

            const prices = new Set();
            // A re-render may add only an inner piece of a price - look at the enclosing .a-price too.
            const enclosing = container.closest ? container.closest(".a-price") : null;
            if (enclosing) {
                prices.add(enclosing);
            }
            if (container.matches && container.matches(".a-price")) {
                prices.add(container);
            }
            container.querySelectorAll(".a-price").forEach((el) => prices.add(el));

            prices.forEach((priceEl) => {
                // No "processed" flag here: Amazon re-renders prices in place (e.g. the main
                // price), which drops our wrappers; just check whether they're still there.
                const allSegments = collectTextSegments(priceEl)
                    .filter((segment) => !segment.node.parentElement.closest(".a-offscreen"));
                if (!allSegments.length) {
                    return;
                }
                const alreadyWrapped = allSegments.every((segment) => segment.node.parentElement.closest(".dc-price-target"));
                if (alreadyWrapped) {
                    return;
                }

                // Prefer the clean hidden copy ("$777.00"); fall back to stitching the visible
                // symbol / whole / fraction pieces together.
                let parsed = null;
                const offscreen = priceEl.querySelector(".a-offscreen");
                if (offscreen) {
                    parsed = parsePriceCandidate((offscreen.textContent || "").replace(/ /g, " ").trim());
                }
                if (!parsed) {
                    const symbol = (priceEl.querySelector(".a-price-symbol") || {}).textContent || "";
                    const whole = ((priceEl.querySelector(".a-price-whole") || {}).textContent || "").replace(/[^\d,]/g, "");
                    const fraction = ((priceEl.querySelector(".a-price-fraction") || {}).textContent || "").replace(/\D/g, "");
                    if (symbol && whole) {
                        parsed = parsePriceCandidate(`${symbol.trim()}${whole}${fraction ? "." + fraction : ""}`);
                    }
                }
                if (!parsed || parsed.code === "RUB") {
                    return;
                }

                const toWrap = allSegments.filter((segment) => !segment.node.parentElement.closest(".dc-price-target"));
                wrapMatchRange(toWrap, { start: 0, end: Infinity }, parsed);
            });
        }

        // The text-node pass above only ever looks at a single text node's own textContent, so
        // it can never see a price whose number and currency symbol/word are split across
        // sibling nodes (e.g. "<span>3 200</span> <span>$</span>", common in real-world markup
        // where the currency sign is templated separately, or hydration frameworks splicing
        // "<!-- -->" comments between text runs). This pass looks at each small container
        // element's combined textContent (which includes descendant text) to find such a price,
        // then wraps only the matched substring itself - not the whole surrounding phrase.
        function scanElementLevel(root) {
            const container = root && root.nodeType === Node.ELEMENT_NODE ? root : document.body;
            if (!container || !container.querySelectorAll) {
                return;
            }

            const candidates = [container, ...container.querySelectorAll("*")];
            // element.textContent of every element in a big subtree is quadratic work; only
            // elements with at most 60 characters of text can hold a price here anyway.
            const lengths = measureTextLengths(container, 60);

            candidates.forEach((element) => {
                if (processed.has(element)) {
                    return;
                }
                const length = lengths.get(element);
                if (!length || length > 60) {
                    return;
                }
                if (element.childNodes.length <= 1) {
                    // Only one child node total (whether text, comment or element) - there's
                    // nothing here that the text-node pass above couldn't already see by itself.
                    // Note this deliberately counts Comment nodes too: React/hydration frameworks
                    // often splice empty "<!-- -->" comments between otherwise-adjacent text runs
                    // (e.g. "2 000<!-- -->" + "<!-- --> до <!-- -->" + "3 000<!-- --> $"), which
                    // splits one logical price across many sibling text nodes without adding any
                    // actual child *elements* - textContent still joins them back together fine.
                    return;
                }
                const text = element.textContent;
                if (!text || !HAS_DIGIT.test(text)) {
                    return;
                }
                if (element.closest(SKIP_ELEMENT_SELECTOR)) {
                    // Amazon prices (.a-price / .a-offscreen) are duplicated in the DOM (hidden +
                    // visible copy) - handled separately by scanAmazonPrices().
                    return;
                }
                if (element.querySelector(".a-price, .dc-price-target")) {
                    // Amazon price inside, or the text-node pass already found and wrapped the
                    // price somewhere inside - don't double up on the parent too.
                    return;
                }

                const parts = extractPriceParts(text);
                if (!parts.length || !parts.some((part) => {
                    const parsed = parsePriceCandidate(part.value);
                    return parsed && parsed.code !== "RUB";
                })) {
                    return;
                }
                // Layout-reading check last (see scan()).
                if (!isElementVisible(element)) {
                    rememberHidden(element);
                    return;
                }

                // Each matched price is wrapped on its own (only its own substring), so a
                // container with several prices (e.g. a "from X to Y $" range) is fine.
                // Last-to-first, re-collecting segments each time, since wrapping splits nodes.
                for (let i = parts.length - 1; i >= 0; i--) {
                    const parsed = parsePriceCandidate(parts[i].value);
                    if (!parsed || parsed.code === "RUB") {
                        continue;
                    }
                    wrapMatchRange(collectTextSegments(element), parts[i], parsed);
                }
            });
        }

        // Text length of every element under container (what textContent.length would be, capped
        // at cap + 1), computed bottom-up in one pass.
        function measureTextLengths(container, cap) {
            const order = [];
            const stack = [container];
            while (stack.length) {
                const el = stack.pop();
                order.push(el);
                for (let child = el.firstElementChild; child; child = child.nextElementSibling) {
                    stack.push(child);
                }
            }
            const lengths = new Map();
            // Children always come after their parent in "order" - walk it backwards.
            for (let i = order.length - 1; i >= 0; i--) {
                const el = order[i];
                let length = 0;
                for (let child = el.firstChild; child; child = child.nextSibling) {
                    if (child.nodeType === Node.TEXT_NODE || child.nodeType === Node.CDATA_SECTION_NODE) {
                        length += child.length;
                    } else if (child.nodeType === Node.ELEMENT_NODE) {
                        length += lengths.get(child) || 0;
                    }
                    if (length > cap) {
                        length = cap + 1;
                        break;
                    }
                }
                lengths.set(el, length);
            }
            return lengths;
        }

        // Prices that were found but not visible yet (collapsed menus, hidden tabs, carousels).
        // A class/style/hidden change can reveal them - only these get re-checked then, instead
        // of rescanning the whole subtree of every element whose class or style changed (busy
        // pages like Steam change classes and styles constantly while scrolling and hovering).
        const hiddenCandidates = new Set();
        const MAX_HIDDEN = 500;
        function rememberHidden(node) {
            if (hiddenCandidates.size >= MAX_HIDDEN) {
                hiddenCandidates.delete(hiddenCandidates.values().next().value);
            }
            hiddenCandidates.add(node);
        }

        // Page changes are collected and handled in one batch when the page is idle (at most
        // ~400 ms later), not synchronously on every single mutation.
        const pendingRoots = new Set();
        const changedAttributes = new Set();
        let flushScheduled = false;
        const whenIdle = window.requestIdleCallback
            ? (fn) => window.requestIdleCallback(fn, { timeout: 400 })
            : (fn) => window.setTimeout(fn, 150);

        function scheduleFlush() {
            if (flushScheduled) {
                return;
            }
            flushScheduled = true;
            whenIdle(flush);
        }

        function flush() {
            flushScheduled = false;
            const started = performance.now();

            if (changedAttributes.size) {
                if (hiddenCandidates.size) {
                    const targets = [...changedAttributes];
                    hiddenCandidates.forEach((node) => {
                        if (!node.isConnected) {
                            hiddenCandidates.delete(node);
                            return;
                        }
                        if (targets.some((target) => target === node || target.contains(node))) {
                            hiddenCandidates.delete(node);
                            pendingRoots.add(node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement);
                        }
                    });
                }
                changedAttributes.clear();
            }

            const queued = [...pendingRoots].filter((root) => root && root.isConnected);
            pendingRoots.clear();
            const queuedSet = new Set(queued);
            // A root inside another queued root gets scanned with it anyway.
            const roots = queued.filter((root) => {
                for (let p = root.parentElement; p; p = p.parentElement) {
                    if (queuedSet.has(p)) {
                        return false;
                    }
                }
                return !root.closest(".dc-price-target");
            });

            for (let i = 0; i < roots.length; i++) {
                // Don't hold the page for long in one go - the rest waits for the next idle moment.
                if (i > 0 && performance.now() - started > 12) {
                    roots.slice(i).forEach((root) => pendingRoots.add(root));
                    scheduleFlush();
                    break;
                }
                try {
                    scan(roots[i]);
                } catch (e) {
                    // A page re-render raced the scan - skip this root.
                }
            }
            // Everything observed during this synchronous pass is our own wrapping of prices.
            observer.takeRecords();
        }

        const observer = new MutationObserver((mutations) => {
            for (const mutation of mutations) {
                if (mutation.type === "childList") {
                    mutation.addedNodes.forEach((added) => {
                        if (added.nodeType === Node.ELEMENT_NODE) {
                            pendingRoots.add(added);
                        } else if (added.nodeType === Node.TEXT_NODE && added.parentElement) {
                            pendingRoots.add(added.parentElement);
                        }
                    });
                } else if (mutation.type === "attributes") {
                    if (hiddenCandidates.size && mutation.target.nodeType === Node.ELEMENT_NODE) {
                        changedAttributes.add(mutation.target);
                    }
                } else if (mutation.type === "characterData" && mutation.target.parentElement) {
                    pendingRoots.add(mutation.target.parentElement);
                }
            }
            if (pendingRoots.size || changedAttributes.size) {
                scheduleFlush();
            }
        });

        scan(document.body);

        observer.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            characterData: true,
            attributeFilter: ["class", "style", "hidden", "aria-hidden"]
        });
    }

    function toLocalDateString(timestamp) {
        if (!timestamp) {
            return "\u043d\u0435\u0442 \u0434\u0430\u043d\u043d\u044b\u0445";
        }
        return new Date(timestamp).toLocaleString("ru-RU");
    }

    async function initOptionsPage() {
        const ttlSlider = document.getElementById("ttlSlider");
        const ttlValue = document.getElementById("ttlValue");
        const lastUpdate = document.getElementById("lastUpdate");
        const ratesList = document.getElementById("ratesList");

        if (!ttlSlider || !ttlValue || !lastUpdate || !ratesList) {
            return;
        }

        const status = await sendMessage({ type: "rates:status" });
        const ratesResponse = await sendMessage({ type: "rates:get" });

        const ttlMinutes = status && status.ok ? status.ttlMinutes : APP.defaultTtlMinutes;
        ttlSlider.min = String(APP.minTtlMinutes);
        ttlSlider.max = String(APP.maxTtlMinutes);
        ttlSlider.value = String(ttlMinutes);
        ttlValue.textContent = `${ttlMinutes} \u043c\u0438\u043d.`;

        lastUpdate.textContent = toLocalDateString(status?.lastUpdated || ratesResponse?.lastUpdated || 0);

        const ratesMap = ratesResponse && ratesResponse.ok ? ratesResponse.rates : null;
        const ratesMeta = ratesResponse && ratesResponse.ok ? ratesResponse.meta : null;
        const entries = Object.entries(ratesMap || {}).sort((a, b) => a[0].localeCompare(b[0]));
        ratesList.innerHTML = "";

        if (!entries.length) {
            const empty = document.createElement("div");
            empty.className = "empty";
            empty.textContent = "Не удалось загрузить курсы валют.";
            ratesList.appendChild(empty);
        } else {
            entries.forEach(([code, rub]) => {
                const name = ratesMeta && ratesMeta[code] && ratesMeta[code].name
                    ? ratesMeta[code].name
                    : code;
                const row = document.createElement("div");
                row.className = "rate-row";
                row.innerHTML = `<span>${code} - ${name}</span><span>${formatAmount(rub, "\u0440\u0443\u0431.")}</span>`;
                ratesList.appendChild(row);
            });
        }

        ttlSlider.addEventListener("input", () => {
            ttlValue.textContent = `${ttlSlider.value} \u043c\u0438\u043d.`;
        });

        ttlSlider.addEventListener("change", async () => {
            const ttl = Number(ttlSlider.value);
            await sendMessage({ type: "rates:set-ttl", ttlMinutes: ttl });
            const refreshed = await sendMessage({ type: "rates:status" });
            ttlValue.textContent = `${refreshed?.ttlMinutes || ttl} \u043c\u0438\u043d.`;
            lastUpdate.textContent = toLocalDateString(refreshed?.lastUpdated || 0);
        });
    }

    async function initPopupPage() {
        const lastUpdate = document.getElementById("popupLastUpdate");
        const ttl = document.getElementById("popupTtl");
        const openOptions = document.getElementById("openOptions");

        if (!lastUpdate || !ttl || !openOptions) {
            return;
        }

        const status = await sendMessage({ type: "rates:status" });
        lastUpdate.textContent = toLocalDateString(status?.lastUpdated || 0);
        ttl.textContent = `${status?.ttlMinutes || APP.defaultTtlMinutes} \u043c\u0438\u043d.`;

        openOptions.addEventListener("click", () => {
            chrome.runtime.openOptionsPage();
        });
    }

    if (location.protocol === "http:" || location.protocol === "https:") {
        initUniversalContent();
    }

    if (location.pathname.endsWith("options.html")) {
        initOptionsPage();
    }

    if (location.pathname.endsWith("popup.html")) {
        initPopupPage();
    }
})();
