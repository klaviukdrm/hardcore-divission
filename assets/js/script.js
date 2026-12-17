let cart = [];
    let currentGalleryImages = [];
    let currentImgIndex = 0;
    let galleryZoomed = false;
    let galleryDragActive = false;
    let galleryDragStartX = 0;
    let galleryDragStartY = 0;
    let galleryPanX = 0;
    let galleryPanY = 0;
    let galleryPanStartX = 0;
    let galleryPanStartY = 0;
    let galleryMovedWhileDragging = false;
    let galleryZoomScale = 1;
    const galleryZoomMin = 1;
    const galleryZoomMax = 3;
    const galleryZoomStep = 0.2;
    let paymentScreenshot = null;
    let deliveryRegion = 'ua';
    let paymentRegion = 'ua';
    let worldPaymentMethod = 'euro';
    let orderStep = 'payment';
    let lastAnimatedOrderStep = null;
    let deliveryData = null;
    let lastScrollTop = 0;
    const pulseCycleMs = 3000;
    const tshirt3xlSurchargeUah = 200;
    const monoPaymentsEnabled = true; // Temporary kill-switch for the mono checkout block
    const cartStorageKey = 'hd_cart_v1';
    const orderDraftStorageKey = 'hd_order_draft_v1';
    const orderRegionPreferenceStorageKey = 'hd_order_region_pref_v1';
    const promoStorageKey = 'hd_promo_v1';
    let holidayNoticeShown = false;
    let activeCatalogCategory = 'all';
    let catalogSearchQuery = '';
    const CATALOG_ITEMS_PER_PAGE = 15;
    let currentCatalogPage = 1;
    let appliedPromo = { code: '', discountPercent: 0 };
    let promoDraftCode = '';
    let promoNotice = { text: '', type: 'neutral' };
    let promoInputExpanded = false;
    let promoToggleIgnoreBlur = false;

    function normalizeCartItem(item) {
        if (!item || typeof item !== 'object') return null;
        const name = String(item.name || '').trim();
        const size = String(item.size || '').trim();
        const uah = Number(item.uah);
        const usd = Number(item.usd);
        if (!name || !size || !Number.isFinite(uah) || !Number.isFinite(usd)) return null;
        const image = String(item.image || '').trim();
        const productSlug = String(item.productSlug || '').trim();
        const color = String(item.color || '').trim();
        return { name, uah, usd, size, image, productSlug, color };
    }

    function loadCartFromStorage() {
        try {
            const raw = localStorage.getItem(cartStorageKey);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) return;
            cart = parsed.map(normalizeCartItem).filter(Boolean);
            syncCartPricesFromCatalog();
        } catch (e) {
            cart = [];
        }
    }

    function readOrderDraft() {
        try {
            const raw = localStorage.getItem(orderDraftStorageKey);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return null;

            const region = String(parsed.region || 'ua').trim() === 'world' ? 'world' : 'ua';
            const step = String(parsed.step || 'delivery').trim() === 'payment' ? 'payment' : 'delivery';
            const delivery = parsed.delivery && typeof parsed.delivery === 'object' ? parsed.delivery : {};

            return {
                region,
                step,
                delivery: {
                    fio: String(delivery.fio || '').trim(),
                    phone: String(delivery.phone || '').trim(),
                    uaFio: String(delivery.uaFio || (String(parsed.region || 'ua').trim() === 'ua' ? delivery.fio || '' : '')).trim(),
                    uaPhone: String(delivery.uaPhone || (String(parsed.region || 'ua').trim() === 'ua' ? delivery.phone || '' : '')).trim(),
                    worldFio: String(delivery.worldFio || (String(parsed.region || 'ua').trim() === 'world' ? delivery.fio || '' : '')).trim(),
                    worldPhone: String(delivery.worldPhone || (String(parsed.region || 'ua').trim() === 'world' ? delivery.phone || '' : '')).trim(),
                    np: String(delivery.np || '').trim(),
                    tg: String(delivery.tg || '').trim().slice(0, 100),
                    worldTg: String(delivery.worldTg || '').trim().slice(0, 100),
                    country: String(delivery.country || '').trim(),
                    regionName: String(delivery.regionName || '').trim(),
                    city: String(delivery.city || '').trim(),
                    address: String(delivery.address || '').trim(),
                    postalCode: String(delivery.postalCode || '').trim(),
                    email: String(delivery.email || '').trim(),
                    postOfficeAddress: String(delivery.postOfficeAddress || '').trim(),
                    residenceAddress: String(delivery.residenceAddress || '').trim()
                }
            };
        } catch (e) {
            return null;
        }
    }

    function writeOrderDraft(draft) {
        try {
            localStorage.setItem(orderDraftStorageKey, JSON.stringify(draft));
        } catch (e) {
            // Ignore storage errors.
        }
    }

    function clearOrderDraft() {
        try {
            localStorage.removeItem(orderDraftStorageKey);
        } catch (e) {
            // Ignore storage errors.
        }
    }

    function readOrderRegionPreference() {
        try {
            const raw = String(localStorage.getItem(orderRegionPreferenceStorageKey) || '').trim();
            return raw === 'world' ? 'world' : 'ua';
        } catch (e) {
            return 'ua';
        }
    }

    function writeOrderRegionPreference(region) {
        try {
            localStorage.setItem(orderRegionPreferenceStorageKey, region === 'world' ? 'world' : 'ua');
        } catch (e) {
            // Ignore storage errors.
        }
    }

    function clearPaymentScreenshot() {
        paymentScreenshot = null;
        const screenshotInput = document.getElementById('orderScreenshot');
        if (screenshotInput) {
            screenshotInput.value = '';
        }
    }

    function normalizePromoCode(value) {
        return String(value || '').trim().toUpperCase();
    }

    function sanitizeDiscountPercent(value) {
        const num = Number(value);
        if (!Number.isFinite(num) || num <= 0) return 0;
        return Math.min(100, Math.round(num * 100) / 100);
    }

    function roundCurrency(value) {
        return Math.round((Number(value) || 0) * 100) / 100;
    }

    function formatCurrencyValue(value) {
        const rounded = roundCurrency(value);
        if (Number.isInteger(rounded)) return String(rounded);
        return rounded.toFixed(2).replace(/\.?0+$/, '');
    }

    function escapeHtml(value) {
        return String(value || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function clearLegacyPromoStorage() {
        try {
            localStorage.removeItem(promoStorageKey);
        } catch (e) {
            // Ignore storage errors.
        }
    }

    function clearAppliedPromo() {
        appliedPromo = { code: '', discountPercent: 0 };
        promoDraftCode = '';
        promoNotice = { text: '', type: 'neutral' };
        try {
            localStorage.removeItem(promoStorageKey);
        } catch (e) {
            // Ignore storage errors.
        }
    }

    function setAppliedPromo(code, discountPercent) {
        const normalizedCode = normalizePromoCode(code);
        const normalizedPercent = sanitizeDiscountPercent(discountPercent);

        if (!normalizedCode || !normalizedPercent) {
            clearAppliedPromo();
            return;
        }

        appliedPromo = {
            code: normalizedCode,
            discountPercent: normalizedPercent
        };
        promoDraftCode = normalizedCode;
    }

    function getAppliedPromo() {
        if (!appliedPromo.code || !appliedPromo.discountPercent) {
            return { code: '', discountPercent: 0 };
        }
        return appliedPromo;
    }

    function getPromoPricing(subtotal) {
        const promo = getAppliedPromo();
        const safeSubtotal = roundCurrency(subtotal);
        const discountAmount = promo.discountPercent
            ? roundCurrency(safeSubtotal * promo.discountPercent / 100)
            : 0;

        return {
            code: promo.code,
            discountPercent: promo.discountPercent,
            subtotal: safeSubtotal,
            discountAmount,
            total: roundCurrency(Math.max(0, safeSubtotal - discountAmount))
        };
    }

    const turboShareProductSlugs = new Set([
        'trbskn-gen1-trbskn-gen1-hoodie',
        'trbskn-gen1-trbskn-gen1-t-shirt',
        'turbonasillia-turbonasillia-hoodie',
        'turbonasillia-turbonasillia-t-shirt',
        'protect-your-karma-protect-your-karma-hoodie',
        'protect-your-karma-protect-your-karma-t-shirt',
        'trbskn-gen2-trbskn-gen2-hoodie',
        'trbskn-gen2-trbskn-gen2-t-shirt',
        'nlyl-nlyl-hoodie',
        'nlyl-nlyl-t-shirt',
        'turb8sk1n-httb-gen3-hoodie',
        'turb8sk1n-httb-gen3-t-shirt'
    ]);

    const designerShareProductSlugs = new Set([
        'handofdust-support-gen1-t-shirt',
        'handofdust-support-gen2-t-shirt'
    ]);

    function normalizeFinanceText(value) {
        return String(value || '').trim().toLowerCase();
    }

    function isTurboShareProduct(product) {
        if (product && product.brand === 'turboskin') return true;
        const slug = normalizeFinanceText(product?.slug);
        return turboShareProductSlugs.has(slug);
    }

    function isDesignerShareProduct(product) {
        if (product && (product.brand === 'designer' || product.brand === 'handofdust')) return true;
        const slug = normalizeFinanceText(product?.slug);
        return designerShareProductSlugs.has(slug);
    }

    function getPrintShareUah(product, item) {
        const category = normalizeFinanceText(product?.category);
        const title = normalizeFinanceText(`${product?.cartName || ''} ${product?.title || ''} ${item?.name || ''}`);
        const size = String(item?.size || '').trim().toUpperCase();
        const sizeSurcharge = size === '3XL' ? tshirt3xlSurchargeUah : 0;
        const productPrice = Number(product?.priceUah) || Math.max(0, (Number(item?.uah) || 0) - sizeSurcharge);
        const isTurboOrDesigner = isTurboShareProduct(product) || isDesignerShareProduct(product);
        const hoodieSleeveThreshold = isTurboOrDesigner ? 1950 : 1850;

        // Specific categories checked first (sweatshirts, hoodies, longsleeves before t-shirts)
        if (category === 'світшоти' || category.includes('світшот') || /sweatshirt/.test(title)) {
            return (productPrice >= 1750 ? 1100 : 1000) + sizeSurcharge;
        }
        if (category === 'худі' || category === 'зіп-худі' || category.includes('худі') || category.includes('худи') || category.includes('зіп') || category.includes('зип') || /hoodie|zip/i.test(title)) {
            if (/zip|зіп|зип/.test(title) || /zip/.test(normalizeFinanceText(product?.slug)) || category.includes('зіп') || category.includes('зип') || productPrice >= 2400) {
                return 1400 + sizeSurcharge;
            }
            if (/batcore/.test(title) || /batcore/.test(normalizeFinanceText(product?.slug)) || productPrice >= 2300) {
                return 1300 + sizeSurcharge;
            }
            return (productPrice >= hoodieSleeveThreshold ? 1200 : 1100) + sizeSurcharge;
        }
        if (category === 'лонгсліви' || category.includes('лонгслів') || /longsleeve|longlsleeve/.test(title)) {
            return (productPrice >= 1550 ? 900 : 800) + sizeSurcharge;
        }
        if (category === 'футболка' || category.includes('футболк') || /\bt-?shirt\b|\btee\b|футболк/.test(title)) {
            return 450 + sizeSurcharge;
        }

        return 0;
    }

    function buildOrderFinanceSummary(orderCode = '') {
        const subtotalUah = roundCurrency(cart.reduce((sum, item) => sum + (Number(item.uah) || 0), 0));
        if (!subtotalUah) return '';

        let printTotal = 0;
        let hdTotal = 0;
        let turboTotal = 0;
        let designerTotal = 0;

        cart.forEach((item) => {
            const product = findCatalogProductForCartItem(item);
            const itemTotal = Number(item.uah) || 0;
            const printShare = getPrintShareUah(product, item);
            const isTurboProduct = isTurboShareProduct(product);
            const isDesignerProduct = isDesignerShareProduct(product);

            printTotal += printShare;
            if (isTurboProduct) {
                hdTotal += 200;
                turboTotal += Math.max(0, itemTotal - printShare - 200);
            } else if (isDesignerProduct) {
                hdTotal += 200;
                designerTotal += Math.max(0, itemTotal - printShare - 200);
            } else {
                hdTotal += Math.max(0, itemTotal - printShare);
            }
        });

        printTotal = roundCurrency(printTotal);
        hdTotal = roundCurrency(hdTotal);
        turboTotal = roundCurrency(turboTotal);
        designerTotal = roundCurrency(designerTotal);

        const promoPricingUah = getPromoPricing(subtotalUah);
        const distributableTotal = promoPricingUah.total;
        let remainingDiscount = promoPricingUah.discountAmount;
        if (remainingDiscount > 0 && turboTotal > 0) {
            const turboDiscount = Math.min(turboTotal, remainingDiscount);
            turboTotal = roundCurrency(turboTotal - turboDiscount);
            remainingDiscount = roundCurrency(remainingDiscount - turboDiscount);
        }
        if (remainingDiscount > 0 && designerTotal > 0) {
            const designerDiscount = Math.min(designerTotal, remainingDiscount);
            designerTotal = roundCurrency(designerTotal - designerDiscount);
            remainingDiscount = roundCurrency(remainingDiscount - designerDiscount);
        }
        if (remainingDiscount > 0 && hdTotal > 0) {
            hdTotal = roundCurrency(Math.max(0, hdTotal - remainingDiscount));
        }
        const discountLine = promoPricingUah.discountAmount > 0
            ? `\n🏷 <b>Знижка:</b> -${formatCurrencyValue(promoPricingUah.discountAmount)}₴`
            : '';
        const turboLine = turboTotal > 0
            ? `\n⚡ <b>ТУРБО:</b> ${formatCurrencyValue(turboTotal)}₴`
            : '';
        const designerLine = designerTotal > 0
            ? `\n🎨 <b>ДИЗАЙНЕР:</b> ${formatCurrencyValue(designerTotal)}₴`
            : '';
        const orderLine = orderCode ? `\n🆔 <b>Номер:</b> ${escapeHtml(orderCode)}` : '';

        return `<b>СУММА</b>${orderLine}\n💰 <b>До розподілу:</b> ${formatCurrencyValue(distributableTotal)}₴${discountLine}\n🖨 <b>ПРІНТ:</b> ${formatCurrencyValue(printTotal)}₴\n🩸 <b>ХД:</b> ${formatCurrencyValue(hdTotal)}₴${turboLine}${designerLine}`;
    }

    function getCheckoutFormValues() {
        const uaFioInput = document.getElementById('orderFIO');
        const uaPhoneInput = document.getElementById('orderPhone');
        const worldFioInput = document.getElementById('orderWorldName');
        const worldPhoneInput = document.getElementById('orderWorldPhone');
        const npInput = document.getElementById('orderNP');
        const tgInput = document.getElementById('orderTG');
        const worldTgInput = document.getElementById('orderWorldTelegram');
        const countryInput = document.getElementById('orderWorldCountry');
        const regionInput = document.getElementById('orderWorldRegion');
        const cityInput = document.getElementById('orderWorldCity');
        const postalInput = document.getElementById('orderWorldPostal');
        const emailInput = document.getElementById('orderWorldEmail');
        const postOfficeInput = document.getElementById('orderWorldPostOffice');
        const residenceInput = document.getElementById('orderWorldResidence');

        return {
            uaFio: String(uaFioInput?.value || '').trim(),
            uaPhone: String(uaPhoneInput?.value || '').trim(),
            worldFio: String(worldFioInput?.value || '').trim(),
            worldPhone: String(worldPhoneInput?.value || '').trim(),
            np: String(npInput?.value || '').trim(),
            tg: String(tgInput?.value || '').trim().slice(0, 100),
            worldTg: String(worldTgInput?.value || '').trim().slice(0, 100),
            country: String(countryInput?.value || '').trim(),
            regionName: String(regionInput?.value || '').trim(),
            city: String(cityInput?.value || '').trim(),
            address: '',
            postalCode: String(postalInput?.value || '').trim(),
            email: String(emailInput?.value || '').trim(),
            postOfficeAddress: String(postOfficeInput?.value || '').trim(),
            residenceAddress: String(residenceInput?.value || '').trim()
        };
    }

    function persistOrderDraft(step = 'delivery') {
        const formValues = getCheckoutFormValues();
        const delivery = deliveryData?.data || {};
        const storedDraft = readOrderDraft();
        const storedDelivery = storedDraft?.delivery || {};
        const hasUaInputs = Boolean(
            document.getElementById('orderFIO') ||
            document.getElementById('orderPhone') ||
            document.getElementById('orderNP') ||
            document.getElementById('orderTG')
        );
        const hasWorldInputs = Boolean(
            document.getElementById('orderWorldCountry') ||
            document.getElementById('orderWorldRegion') ||
            document.getElementById('orderWorldPostal') ||
            document.getElementById('orderWorldCity') ||
            document.getElementById('orderWorldPhone') ||
            document.getElementById('orderWorldName') ||
            document.getElementById('orderWorldEmail') ||
            document.getElementById('orderWorldPostOffice') ||
            document.getElementById('orderWorldResidence')
        );

        let mergedDelivery;
        if (hasUaInputs) {
            mergedDelivery = {
                fio: '',
                phone: '',
                uaFio: formValues.uaFio,
                uaPhone: formValues.uaPhone,
                worldFio: String(storedDelivery.worldFio || (deliveryRegion === 'world' ? delivery.fio || '' : '')).trim(),
                worldPhone: String(storedDelivery.worldPhone || (deliveryRegion === 'world' ? delivery.phone || '' : '')).trim(),
                np: formValues.np,
                tg: formValues.tg,
                worldTg: String(storedDelivery.worldTg || '').trim().slice(0, 100),
                country: '',
                regionName: '',
                city: '',
                address: '',
                postalCode: '',
                email: '',
                postOfficeAddress: '',
                residenceAddress: ''
            };
        } else if (hasWorldInputs) {
            mergedDelivery = {
                fio: '',
                phone: '',
                uaFio: String(storedDelivery.uaFio || (deliveryRegion === 'ua' ? delivery.fio || '' : '')).trim(),
                uaPhone: String(storedDelivery.uaPhone || (deliveryRegion === 'ua' ? delivery.phone || '' : '')).trim(),
                worldFio: formValues.worldFio,
                worldPhone: formValues.worldPhone,
                np: '',
                tg: String(storedDelivery.tg || '').trim().slice(0, 100),
                worldTg: formValues.worldTg,
                country: formValues.country,
                regionName: formValues.regionName,
                city: formValues.city,
                address: '',
                postalCode: formValues.postalCode,
                email: formValues.email,
                postOfficeAddress: formValues.postOfficeAddress,
                residenceAddress: formValues.residenceAddress
            };
        } else {
            mergedDelivery = {
                fio: '',
                phone: '',
                uaFio: String(storedDelivery.uaFio || (deliveryRegion === 'ua' ? delivery.fio || '' : '')).trim(),
                uaPhone: String(storedDelivery.uaPhone || (deliveryRegion === 'ua' ? delivery.phone || '' : '')).trim(),
                worldFio: String(storedDelivery.worldFio || (deliveryRegion === 'world' ? delivery.fio || '' : '')).trim(),
                worldPhone: String(storedDelivery.worldPhone || (deliveryRegion === 'world' ? delivery.phone || '' : '')).trim(),
                np: String(delivery.np || '').trim(),
                tg: String(delivery.tg || '').trim().slice(0, 100),
                worldTg: String(delivery.worldTg || '').trim().slice(0, 100),
                country: String(delivery.country || '').trim(),
                regionName: String(delivery.regionName || '').trim(),
                city: String(delivery.city || '').trim(),
                address: String(delivery.address || '').trim(),
                postalCode: String(delivery.postalCode || '').trim(),
                email: String(delivery.email || '').trim(),
                postOfficeAddress: String(delivery.postOfficeAddress || '').trim(),
                residenceAddress: String(delivery.residenceAddress || '').trim()
            };
        }

        const hasContent = Boolean(
            mergedDelivery.fio ||
            mergedDelivery.phone ||
            mergedDelivery.uaFio ||
            mergedDelivery.uaPhone ||
            mergedDelivery.worldFio ||
            mergedDelivery.worldPhone ||
            mergedDelivery.np ||
            mergedDelivery.tg ||
            mergedDelivery.worldTg ||
            mergedDelivery.country ||
            mergedDelivery.regionName ||
            mergedDelivery.city ||
            mergedDelivery.address ||
            mergedDelivery.postalCode ||
            mergedDelivery.email ||
            mergedDelivery.postOfficeAddress ||
            mergedDelivery.residenceAddress ||
            deliveryData
        );
        if (!hasContent) {
            clearOrderDraft();
            return;
        }

        writeOrderDraft({
            region: deliveryRegion === 'world' ? 'world' : 'ua',
            step: step === 'payment' ? 'payment' : 'delivery',
            delivery: mergedDelivery
        });
    }

    function restoreOrderDraft() {
        const draft = readOrderDraft();
        if (!draft) return null;

        deliveryRegion = draft.region;
        paymentRegion = draft.step === 'payment' ? draft.region : 'ua';
        orderStep = draft.step;
        const branchDelivery = draft.region === 'world'
            ? {
                fio: String(draft.delivery.worldFio || '').trim(),
                phone: String(draft.delivery.worldPhone || '').trim(),
                tg: String(draft.delivery.worldTg || '').trim().slice(0, 100),
                country: String(draft.delivery.country || '').trim(),
                regionName: String(draft.delivery.regionName || '').trim(),
                city: String(draft.delivery.city || '').trim(),
                address: String(draft.delivery.address || draft.delivery.residenceAddress || '').trim(),
                postalCode: String(draft.delivery.postalCode || '').trim(),
                email: String(draft.delivery.email || '').trim(),
                postOfficeAddress: String(draft.delivery.postOfficeAddress || '').trim(),
                residenceAddress: String(draft.delivery.residenceAddress || '').trim()
            }
            : {
                fio: String(draft.delivery.uaFio || '').trim(),
                phone: String(draft.delivery.uaPhone || '').trim(),
                np: String(draft.delivery.np || '').trim(),
                tg: String(draft.delivery.tg || '').trim().slice(0, 100)
            };
        deliveryData = Object.values(branchDelivery).some(Boolean)
            ? { region: draft.region, data: branchDelivery }
            : null;

        return draft;
    }

    function getCatalogProducts() {
        return Array.isArray(window.PRODUCTS_DATA) ? window.PRODUCTS_DATA : [];
    }

    function extractCatalogCardCartName(card) {
        const buyBtn = card ? card.querySelector('.buy-btn') : null;
        const onclickValue = String(buyBtn ? buyBtn.getAttribute('onclick') || '' : '');
        const match = onclickValue.match(/addToCart\('([^']+)'/);
        return match ? String(match[1] || '').trim() : '';
    }

    function findCatalogProductForCard(card) {
        const products = getCatalogProducts();
        if (!products.length || !card) return null;

        const normalize = (value) => String(value || '').trim().toLowerCase();
        const cardCategory = normalize(card.getAttribute('data-category'));
        const cardTitle = normalize(card.querySelector('.product-title') ? card.querySelector('.product-title').textContent : '');
        const cardCartName = normalize(extractCatalogCardCartName(card));

        return products.find((product) => {
            if (!product) return false;

            const productCategory = normalize(product.category);
            const productTitle = normalize(product.title);
            const productCartName = normalize(product.cartName || product.title);

            return Boolean(
                (!cardCategory || cardCategory === productCategory) &&
                (
                    (cardCartName && (cardCartName === productCartName || cardCartName === productTitle)) ||
                    (cardTitle && (cardTitle === productTitle || cardTitle === productCartName))
                )
            );
        }) || null;
    }

    function syncCatalogDescriptionsFromData() {
        const products = getCatalogProducts();
        if (!products.length) return;

        const lang = localStorage.getItem('preferred_lang') || 'ua';
        const cards = document.querySelectorAll('.shop-grid .product-card');

        cards.forEach((card) => {
            const descEl = card.querySelector('.product-desc');
            if (!descEl) return;

            const product = findCatalogProductForCard(card);
            if (!product) return;

            const descUa = String(product.descUa || '').trim();
            const descEng = String(product.descEng || '').trim();
            if (!descUa && !descEng) return;

            if (descUa) descEl.setAttribute('data-ua', descUa);
            if (descEng) descEl.setAttribute('data-eng', descEng);

            const nextText = lang === 'ua' ? (descUa || descEng) : (descEng || descUa);
            if (nextText) {
                descEl.innerText = nextText;
            }
        });
    }

    function findCatalogProductForCartItem(item) {
        const products = getCatalogProducts();
        if (!products.length || !item) return null;

        const normalize = (value) => String(value || '').trim().toLowerCase();
        const itemSlug = normalize(item.productSlug);
        const itemName = normalize(item.name);

        return products.find((product) => {
            if (!product) return false;

            const productSlug = normalize(product.slug);
            const productCartName = normalize(product.cartName || product.title);
            const productTitle = normalize(product.title);

            return Boolean(
                (itemSlug && itemSlug === productSlug) ||
                (itemName && (itemName === productCartName || itemName === productTitle))
            );
        }) || null;
    }

    function syncCartPricesFromCatalog() {
        if (!Array.isArray(cart) || !cart.length) return;

        cart = cart.filter((item) => {
            const product = findCatalogProductForCartItem(item);
            return !(product && product.archived);
        }).map((item) => {
            const product = findCatalogProductForCartItem(item);
            if (!product) return item;

            const size = String(item.size || '').trim().toUpperCase();
            const sizeSurchargeUah = size === '3XL' ? tshirt3xlSurchargeUah : 0;

            return {
                ...item,
                uah: (Number(product.priceUah) || 0) + sizeSurchargeUah,
                usd: Number(product.priceUsd) || 0
            };
        });

        saveCartToStorage();
    }

    function saveCartToStorage() {
        try {
            localStorage.setItem(cartStorageKey, JSON.stringify(cart));
        } catch (e) {
            // Ignore storage errors (private mode/quota).
        }
    }

    function updateCartCount() {
        const cartCountEl = document.getElementById('cart-count');
        if (!cartCountEl) return;
        cartCountEl.innerText = String(cart.length);
    }

    loadCartFromStorage();
    clearLegacyPromoStorage();

    function isTshirtItem(name) {
        const str = String(name || '').toLowerCase();
        if (str.includes('sweatshirt') || str.includes('hoodie') || str.includes('longsleeve') || str.includes('світшот') || str.includes('худі') || str.includes('зіп') || str.includes('зип') || str.includes('zip')) return false;
        return /\bt-?shirt\b|\btee\b|футболк/i.test(str);
    }

    function extractNumericPrice(priceText) {
        const normalized = String(priceText || '').replace(',', '.');
        const match = normalized.match(/[\d.]+/);
        return match ? Number(match[0]) : 0;
    }

    function refreshCatalogPricePreview() {
        const lang = localStorage.getItem('preferred_lang') || 'ua';
        const cards = document.querySelectorAll('.shop-grid .product-card');

        cards.forEach((card) => {
            const priceEl = card.querySelector('.price');
            const sizeSelect = card.querySelector('select');
            const buyBtn = card.querySelector('.buy-btn');
            if (!priceEl || !sizeSelect || !buyBtn) return;

            const baseUahLabel = priceEl.getAttribute('data-uah') || '';
            const baseUsdLabel = priceEl.getAttribute('data-usd') || '';
            const onclickText = buyBtn.getAttribute('onclick') || '';

            const is3xl = String(sizeSelect.value || '').toUpperCase() === '3XL';
            const surchargeUah = is3xl ? tshirt3xlSurchargeUah : 0;

            if (lang === 'ua') {
                const baseUah = extractNumericPrice(baseUahLabel);
                priceEl.innerText = `${baseUah + surchargeUah}₴`;
            } else {
                priceEl.innerText = baseUsdLabel;
            }
        });
    }

    function generatePublicOrderCode() {
        const digits = '0123456789';
        const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        const chars = [];

        for (let i = 0; i < 3; i += 1) {
            chars.push(digits[Math.floor(Math.random() * digits.length)]);
        }
        for (let i = 0; i < 4; i += 1) {
            chars.push(letters[Math.floor(Math.random() * letters.length)]);
        }

        for (let i = chars.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1));
            [chars[i], chars[j]] = [chars[j], chars[i]];
        }

        return chars.join('');
    }

    function syncPulsePhase() {
        const offset = -(Date.now() % pulseCycleMs);
        document.documentElement.style.setProperty('--pulse-sync-delay', `${offset}ms`);
    }

    syncPulsePhase();

    window.onscroll = null;

    function showToast(text, duration = 3000) {
        const container = document.getElementById('toast-container');
        if (!container) return;

        const durationMs = Math.max(1200, Number(duration) || 3000);
        const toastIconHtml = `<img class="toast-icon-img" src="images/necherep.webp" alt="" aria-hidden="true">`;
        const formattedText = escapeHtml(text).replace(/💀/g, toastIconHtml);
        const toast = document.createElement('div');
        toast.className = 'toast';
        toast.setAttribute('role', 'status');
        toast.setAttribute('aria-live', 'polite');
        toast.innerHTML = `
            <div class="toast-body">
                <span class="toast-text">${formattedText}</span>
                <button type="button" class="toast-close" aria-label="Close">&#10005;</button>
            </div>
            <div class="toast-progress"><span style="animation-duration:${durationMs}ms;"></span></div>
        `;

        container.appendChild(toast);
        requestAnimationFrame(() => {
            toast.classList.add('is-visible');
        });

        let removed = false;
        const dismiss = () => {
            if (removed) return;
            removed = true;
            toast.classList.remove('is-visible');
            setTimeout(() => {
                toast.remove();
            }, 240);
        };

        const closeBtn = toast.querySelector('.toast-close');
        if (closeBtn) {
            closeBtn.addEventListener('click', dismiss);
        }

        setTimeout(dismiss, durationMs);
    }

    function showWorldwideIbanHint() {
        const lang = localStorage.getItem('preferred_lang') || 'ua';
        const text = lang === 'ua'
            ? 'Це банк Великобританії, тому вказуйте країну: Великобританія.'
            : 'This is a UK bank, so set the country to United Kingdom.';
        showToast(text, 7000);
    }

    function copyVal(val) {
        const lang = localStorage.getItem('preferred_lang') || 'ua';
        const msgOk = lang === 'ua' ? 'СКОПІЙОВАНО! 💀' : 'COPIED! 💀';
        const msgFail = lang === 'ua' ? 'НЕ ВДАЛОСЯ СКОПІЮВАТИ' : 'COPY FAILED';

        function fallbackCopy() {
            const textarea = document.createElement('textarea');
            textarea.value = val;
            textarea.setAttribute('readonly', '');
            textarea.style.position = 'fixed';
            textarea.style.top = '-1000px';
            textarea.style.opacity = '0';
            document.body.appendChild(textarea);
            textarea.select();
            try {
                const ok = document.execCommand('copy');
                showToast(ok ? msgOk : msgFail);
            } catch (e) {
                showToast(msgFail);
            }
            document.body.removeChild(textarea);
        }

        if (navigator.clipboard && window.isSecureContext) {
            navigator.clipboard.writeText(val).then(() => showToast(msgOk)).catch(fallbackCopy);
        } else {
            fallbackCopy();
        }
    }

    function clearMonoReturnFlag() {
        try {
            const url = new URL(window.location.href);
            url.searchParams.delete('mono_payment');
            url.searchParams.delete('mono_reference');
            window.history.replaceState({}, document.title, `${url.pathname}${url.search}${url.hash}`);
        } catch (e) {
            // Ignore URL cleanup failures.
        }
    }

    function handleMonoReturnFromUrl() {
        try {
            const url = new URL(window.location.href);
            if (url.searchParams.get('mono_payment') !== 'success') return false;

            cart = [];
            saveCartToStorage();
            updateCartCount();
            clearPaymentScreenshot();
            clearAppliedPromo();
            deliveryData = null;
            deliveryRegion = 'ua';
            paymentRegion = 'ua';
            clearOrderDraft();
            renderOrderSuccess('mono');
            clearMonoReturnFlag();
            return true;
        } catch (e) {
            return false;
        }
    }

    function toggleSizePanel() {
        const panel = document.getElementById('sizePanel');
        const isActive = panel.classList.toggle('active');
        panel.setAttribute('aria-hidden', String(!isActive));
    }
    function setSizeType(type) {
        const img = document.getElementById('mainSizeImg');
        const btnT = document.getElementById('size-btn-t');
        const btnS = document.getElementById('size-btn-s');
        const btnH = document.getElementById('size-btn-h');
        const btnZH = document.getElementById('size-btn-zh');
        const buttons = [btnT, btnS, btnH, btnZH].filter(Boolean);

        buttons.forEach((btn) => {
            btn.style.background = '#222';
            btn.style.color = '#888';
            btn.style.border = '1px solid #333';
        });

        if (type === 'tshirt') {
            if (img) img.src = 'images/photo_3_2026-11-01_02-18-04.jpg';
            if (btnT) {
                btnT.style.background = 'var(--blood)';
                btnT.style.color = 'white';
                btnT.style.border = 'none';
            }
        } else if (type === 'sweatshirt') {
            if (img) img.src = 'images/ChatGPT Image.png';
            if (btnS) {
                btnS.style.background = 'var(--blood)';
                btnS.style.color = 'white';
                btnS.style.border = 'none';
            }
        } else if (type === 'ziphoodie' || type === 'zip-hoodie') {
            if (img) img.src = 'images/photo_4_2026-11-01_02-18-05.jpg';
            if (btnZH) {
                btnZH.style.background = 'var(--blood)';
                btnZH.style.color = 'white';
                btnZH.style.border = 'none';
            }
        } else if (type === 'premium-hoodie' || type === 'premiumhoodie') {
            if (img) img.src = 'images/photo_2_2026-11-01_02-18-04.jpg';
            if (btnH) {
                btnH.style.background = 'var(--blood)';
                btnH.style.color = 'white';
                btnH.style.border = 'none';
            }
        } else {
            if (img) img.src = 'images/photo_1_2026-11-01_02-18-04.jpg';
            if (btnH) {
                btnH.style.background = 'var(--blood)';
                btnH.style.color = 'white';
                btnH.style.border = 'none';
            }
        }
    }
    function getGalleryPoint(event) {
        if (event.touches && event.touches.length) {
            return { x: event.touches[0].clientX, y: event.touches[0].clientY };
        }
        if (event.changedTouches && event.changedTouches.length) {
            return { x: event.changedTouches[0].clientX, y: event.changedTouches[0].clientY };
        }
        return { x: event.clientX, y: event.clientY };
    }

    function updateGalleryNavVisibility() {
        const galleryEl = document.getElementById('gallery');
        if (!galleryEl) return;
        const showNav = currentGalleryImages.length > 1 && !galleryZoomed;
        galleryEl.querySelectorAll('.gallery-nav').forEach((btn) => {
            btn.style.display = showNav ? '' : 'none';
        });
    }

    function applyGalleryZoomState() {
        const galleryImgEl = document.getElementById('galleryImg');
        if (!galleryImgEl) return;

        if (!galleryZoomed) {
            galleryImgEl.classList.remove('gallery-img-focus', 'gallery-img-zoomed', 'gallery-img-dragging');
            galleryImgEl.style.transform = '';
            galleryImgEl.style.cursor = '';
            galleryPanX = 0;
            galleryPanY = 0;
            galleryDragActive = false;
            galleryZoomScale = galleryZoomMin;
            updateGalleryNavVisibility();
            return;
        }

        if (galleryZoomScale <= galleryZoomMin) {
            galleryPanX = 0;
            galleryPanY = 0;
            galleryDragActive = false;
        }

        const isRealZoom = galleryZoomScale > galleryZoomMin;
        galleryImgEl.classList.add('gallery-img-focus');
        galleryImgEl.classList.toggle('gallery-img-zoomed', isRealZoom);
        galleryImgEl.classList.toggle('gallery-img-dragging', galleryDragActive && isRealZoom);
        galleryImgEl.style.transform = isRealZoom
            ? `translate(${galleryPanX}px, ${galleryPanY}px) scale(${galleryZoomScale})`
            : '';
        if (isRealZoom) {
            galleryImgEl.style.cursor = galleryDragActive ? 'grabbing' : 'grab';
        } else {
            galleryImgEl.style.cursor = 'zoom-out';
        }
        updateGalleryNavVisibility();
    }

    function toggleGalleryZoom() {
        if (galleryMovedWhileDragging) {
            galleryMovedWhileDragging = false;
            return;
        }
        galleryZoomed = !galleryZoomed;
        galleryZoomScale = galleryZoomMin;
        galleryPanX = 0;
        galleryPanY = 0;
        galleryDragActive = false;
        applyGalleryZoomState();
    }

    function startGalleryDrag(event) {
        if (!galleryZoomed || galleryZoomScale <= galleryZoomMin) return;
        const point = getGalleryPoint(event);
        galleryDragActive = true;
        galleryPanStartX = galleryPanX;
        galleryPanStartY = galleryPanY;
        galleryDragStartX = point.x;
        galleryDragStartY = point.y;
        galleryMovedWhileDragging = false;
        applyGalleryZoomState();
        if (event.type === 'mousedown') {
            event.preventDefault();
        }
    }

    function onGalleryWheel(event) {
        if (!galleryZoomed) return;
        event.preventDefault();
        const delta = event.deltaY < 0 ? galleryZoomStep : -galleryZoomStep;
        galleryZoomScale = Math.min(galleryZoomMax, Math.max(galleryZoomMin, galleryZoomScale + delta));
        if (galleryZoomScale <= galleryZoomMin) {
            galleryPanX = 0;
            galleryPanY = 0;
            galleryDragActive = false;
        }
        applyGalleryZoomState();
    }

    function moveGalleryDrag(event) {
        if (!galleryZoomed || !galleryDragActive) return;
        const point = getGalleryPoint(event);
        const deltaX = point.x - galleryDragStartX;
        const deltaY = point.y - galleryDragStartY;
        if (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3) {
            galleryMovedWhileDragging = true;
        }
        galleryPanX = galleryPanStartX + deltaX;
        galleryPanY = galleryPanStartY + deltaY;
        const galleryImgEl = document.getElementById('galleryImg');
        if (galleryImgEl) {
            galleryImgEl.style.transform = `translate(${galleryPanX}px, ${galleryPanY}px) scale(${galleryZoomScale})`;
        }
        event.preventDefault();
    }

    function stopGalleryDrag() {
        if (!galleryDragActive) return;
        galleryDragActive = false;
        applyGalleryZoomState();
    }

    window.addEventListener('mousemove', moveGalleryDrag);
    window.addEventListener('mouseup', stopGalleryDrag);
    window.addEventListener('touchmove', moveGalleryDrag, { passive: false });
    window.addEventListener('touchend', stopGalleryDrag);
    window.addEventListener('touchcancel', stopGalleryDrag);

    function openGallery(images, startIndex = 0) {
        currentGalleryImages = Array.isArray(images) ? images : [];
        if (!currentGalleryImages.length) return;
        currentImgIndex = Number.isInteger(startIndex) && startIndex >= 0 ? startIndex : 0;
        if (currentImgIndex >= currentGalleryImages.length) {
            currentImgIndex = 0;
        }
        galleryZoomed = false;
        galleryDragActive = false;
        galleryMovedWhileDragging = false;
        galleryPanX = 0;
        galleryPanY = 0;

        const galleryEl = document.getElementById('gallery');
        const galleryImgEl = document.getElementById('galleryImg');
        if (!galleryEl || !galleryImgEl) return;

        galleryImgEl.src = currentGalleryImages[currentImgIndex] || currentGalleryImages[0];
        galleryImgEl.onclick = toggleGalleryZoom;
        galleryImgEl.onmousedown = startGalleryDrag;
        galleryImgEl.ontouchstart = startGalleryDrag;
        galleryImgEl.onwheel = onGalleryWheel;
        galleryImgEl.ondragstart = () => false;

        updateGalleryNavVisibility();
        applyGalleryZoomState();
        galleryEl.style.display = 'flex';
    }
    function closeGallery() {
        const galleryEl = document.getElementById('gallery');
        if (galleryEl) galleryEl.style.display = 'none';
        galleryZoomed = false;
        galleryDragActive = false;
        galleryMovedWhileDragging = false;
        galleryZoomScale = galleryZoomMin;
        galleryPanX = 0;
        galleryPanY = 0;
        applyGalleryZoomState();
    }
    function initGalleryBackdropClose() {
        const galleryEl = document.getElementById('gallery');
        if (!galleryEl) return;

        galleryEl.addEventListener('click', (event) => {
            if (event.target === galleryEl) {
                closeGallery();
            }
        });
    }
    function changeImg(dir) {
        if (!currentGalleryImages.length || currentGalleryImages.length === 1 || galleryZoomed) return;
        currentImgIndex = (currentImgIndex + dir + currentGalleryImages.length) % currentGalleryImages.length;
        const galleryImgEl = document.getElementById('galleryImg');
        if (!galleryImgEl) return;
        galleryImgEl.src = currentGalleryImages[currentImgIndex];
        galleryPanX = 0;
        galleryPanY = 0;
        applyGalleryZoomState();
    }
    function closeCartModal() {
        const modal = document.getElementById('cartModal');
        if (!modal) return;
        modal.style.display = 'none';
        clearAppliedPromo();
        renderCart();
    }

    function showCartHolidayNotice() {
        if (!Array.isArray(cart) || cart.length === 0) return;
        if (holidayNoticeShown) return;
        holidayNoticeShown = true;

        const existing = document.getElementById('cartHolidayPush');
        if (existing) existing.remove();

        const lang = localStorage.getItem('preferred_lang') || 'ua';
        const title = lang === 'ua'
            ? 'ВАЖЛИВО ЩОДО ВІДПРАВОК'
            : 'SHIPPING NOTICE';
        const text = lang === 'ua'
            ? 'З 30 грудня по 3 січня виробництво у відпустці. Замовлення до 23 грудня включно відправимо до Нового року, після 23 грудня — вже після 3 січня.'
            : 'Production is on holiday from Dec 30 to Jan 3. Orders placed by Dec 23 ship before New Year; orders after Dec 23 will ship after Jan 3.';

        const durationMs = 12000;
        const notice = document.createElement('div');
        notice.id = 'cartHolidayPush';
        notice.className = 'cart-holiday-push';
        notice.setAttribute('role', 'status');
        notice.setAttribute('aria-live', 'polite');
        notice.innerHTML = `
            <div class="cart-holiday-push-head">
                <span class="cart-holiday-push-title">${title}</span>
                <button type="button" class="cart-holiday-push-close" aria-label="Close">&#10005;</button>
            </div>
            <p class="cart-holiday-push-text">${text}</p>
            <div class="cart-holiday-push-progress"><span style="animation-duration:${durationMs}ms;"></span></div>
        `;

        document.body.appendChild(notice);
        requestAnimationFrame(() => {
            notice.classList.add('is-visible');
        });

        let removed = false;
        const dismiss = () => {
            if (removed) return;
            removed = true;
            notice.classList.remove('is-visible');
            setTimeout(() => {
                notice.remove();
            }, 260);
        };

        const closeBtn = notice.querySelector('.cart-holiday-push-close');
        if (closeBtn) {
            closeBtn.addEventListener('click', dismiss);
        }

        setTimeout(dismiss, durationMs);
    }

    function toggleCart() {
        const modal = document.getElementById('cartModal');
        if (!modal) return;

        if (modal.style.display === 'flex') {
            closeCartModal();
            return;
        }

        modal.style.display = 'flex';
        renderCart();
        showCartHolidayNotice();
    }
    function addToCart(name, uah, usd, sizeId, meta) {
    const size = document.getElementById(sizeId).value;
    const lang = localStorage.getItem('preferred_lang') || 'ua';
    const sizeSurchargeUah = size === '3XL' ? tshirt3xlSurchargeUah : 0;
    const options = meta && typeof meta === 'object' ? meta : {};
    cart.push({
        name,
        uah: uah + sizeSurchargeUah,
        usd,
        size,
        image: String(options.image || '').trim(),
        productSlug: String(options.productSlug || '').trim(),
        color: String(options.color || '').trim()
    });
    saveCartToStorage();
    updateCartCount();
    
    const msg = lang === 'ua' ? 'ДОДАНО В КОШИК 💀' : 'ADDED TO CART 💀';
    showToast(msg);
}
    function removeFromCart(index) {
        cart.splice(index, 1);
        saveCartToStorage();
        updateCartCount();
        renderCart();
    }
    function renderCart() {
    syncCartPricesFromCatalog();
    updateCartCount();
    const list = document.getElementById('cartItemsList');
    const totalEl = document.getElementById('cartTotal');
    const suggestionEl = document.getElementById('cartSuggestion');
    if (!list || !totalEl) return;
    const lang = localStorage.getItem('preferred_lang') || 'ua';
    const totalText = lang === 'ua' ? 'Всього' : 'Total';
    const currency = lang === 'ua' ? '₴' : '€';
    const sizePrefix = lang === 'ua' ? 'РОЗМІР' : 'SIZE';
    let total = 0;

    if (!cart.length) {
        const emptyTitle = lang === 'ua' ? 'Кошик порожній' : 'Your cart is empty';
        const emptySub = lang === 'ua'
            ? 'Додайте речі з каталогу, щоб оформити замовлення'
            : 'Add items from the catalog to proceed to checkout';
        list.innerHTML = `
            <div class="cart-empty-state">
                <div class="cart-empty-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="8" cy="21" r="1" fill="currentColor"></circle>
                        <circle cx="19" cy="21" r="1" fill="currentColor"></circle>
                        <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"></path>
                    </svg>
                </div>
                <p class="cart-empty-title">${emptyTitle}</p>
                <p class="cart-empty-sub">${emptySub}</p>
            </div>
        `;
    } else {
        list.innerHTML = cart.map((item, idx) => {
            const itemPrice = lang === 'ua' ? item.uah : item.usd;
            total += itemPrice;
            const catalogProduct = findCatalogProductForCartItem(item);
            const thumbSrc = String(item.image || '').trim()
                || (catalogProduct && (catalogProduct.image || (Array.isArray(catalogProduct.gallery) && catalogProduct.gallery[0])))
                || '';
            const thumbMarkup = thumbSrc
                ? `<img class="cart-item-thumb" src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(item.name)}" loading="lazy" decoding="async">`
                : `<div class="cart-item-thumb cart-item-thumb-placeholder" aria-hidden="true">HD</div>`;
            return `
                <div class="cart-item">
                    ${thumbMarkup}
                    <div class="cart-item-details">
                        <div class="cart-item-name">${escapeHtml(item.name)}</div>
                        <div class="cart-item-meta">
                            <span class="cart-item-size">${sizePrefix}: ${escapeHtml(item.size)}</span>
                        </div>
                    </div>
                    <div class="cart-item-right">
                        <span class="cart-item-price">${formatCurrencyValue(itemPrice)}${currency}</span>
                        <button type="button" class="remove-item" onclick="removeFromCart(${idx})" aria-label="Remove">&#10005;</button>
                    </div>
                </div>
            `;
        }).join('');
    }

    const promoPricing = getPromoPricing(total);
    const currentAppliedPromo = getAppliedPromo();
    const hasAppliedPromo = Boolean(currentAppliedPromo.code) && Boolean(currentAppliedPromo.discountPercent);
    const hasPromoDiscount = promoPricing.discountAmount > 0;
    totalEl.innerHTML = hasPromoDiscount
        ? `<span class="cart-total-label">${totalText}</span>
           <span class="cart-total-prices">
               <span class="cart-total-discount-badge">-${promoPricing.discountPercent}%</span>
               <span class="cart-total-old">${formatCurrencyValue(promoPricing.subtotal)}${currency}</span>
               <span class="cart-total-value is-discounted">${formatCurrencyValue(promoPricing.total)}${currency}</span>
           </span>`
        : `<span class="cart-total-label">${totalText}</span>
           <span class="cart-total-value">${formatCurrencyValue(total)}${currency}</span>`;

    let promoMount = document.getElementById('cartPromoMount');
    if (!promoMount) {
        promoMount = document.createElement('div');
        promoMount.id = 'cartPromoMount';
        totalEl.insertAdjacentElement('afterend', promoMount);
    }

    const promoTitle = lang === 'ua' ? 'Маєте промокод?' : 'Have a promo code?';
    const promoPlaceholder = lang === 'ua' ? 'Введіть промокод та натисніть Enter' : 'Enter promo code and press Enter';
    const promoInputText = promoNotice.text || '';
    const promoInputValue = promoInputText || promoDraftCode || currentAppliedPromo.code;
    const promoStateClass = promoNotice.type === 'error'
        ? ' is-error'
        : ((promoNotice.type === 'success' || hasPromoDiscount || hasAppliedPromo) ? ' is-success' : '');
    const showPromoInput = promoInputExpanded;

    promoMount.innerHTML = `
        <div class="cart-promo-wrap">
            <button type="button" id="cartPromoToggle" class="cart-promo-toggle${showPromoInput ? ' is-open' : ''}" aria-expanded="${showPromoInput ? 'true' : 'false'}" aria-pressed="${showPromoInput ? 'true' : 'false'}">
                <span class="cart-promo-toggle-text">${promoTitle}</span>
                <span class="cart-promo-toggle-arrow" aria-hidden="true">&#9662;</span>
            </button>
            <div id="cartPromoField" class="cart-promo-field" style="display:${showPromoInput ? 'block' : 'none'};">
                <input type="text" id="cartPromoInput" class="cart-promo-input${promoStateClass}" placeholder="${promoPlaceholder}" value="${escapeHtml(promoInputValue)}">
            </div>
        </div>
    `;

    const promoToggle = document.getElementById('cartPromoToggle');
    const promoField = document.getElementById('cartPromoField');
    const promoInput = document.getElementById('cartPromoInput');
    if (promoToggle && promoField && promoInput) {
        promoToggle.addEventListener('mousedown', () => {
            if (!promoInputExpanded) return;
            promoToggleIgnoreBlur = true;
        });
        promoToggle.addEventListener('click', () => {
            promoInputExpanded = !promoInputExpanded;
            promoField.style.display = promoInputExpanded ? 'block' : 'none';
            promoToggle.classList.toggle('is-open', promoInputExpanded);
            promoToggle.setAttribute('aria-expanded', promoInputExpanded ? 'true' : 'false');
            promoToggle.setAttribute('aria-pressed', promoInputExpanded ? 'true' : 'false');
            if (promoInputExpanded) {
                promoInput.focus();
            }
            promoToggleIgnoreBlur = false;
        });
    }
    if (promoInput) {
        promoInput.addEventListener('focus', () => {
            if (!promoNotice.text) return;
            promoInput.value = promoDraftCode || getAppliedPromo().code || '';
            promoInput.classList.remove('is-error', 'is-success');
        });
        promoInput.addEventListener('input', (event) => {
            promoDraftCode = String(event.target.value || '');
            promoNotice = { text: '', type: 'neutral' };
        });
        promoInput.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            applyPromoCode(promoInput.value);
        });
        promoInput.addEventListener('blur', () => {
            if (promoToggleIgnoreBlur) {
                promoToggleIgnoreBlur = false;
                return;
            }
            applyPromoCode(promoInput.value);
        });
    }

    if (!suggestionEl) return;
    const products = Array.isArray(window.PRODUCTS_DATA) ? window.PRODUCTS_DATA : [];
    const preorderProduct = products.find((p) => Boolean(p && p.isPreorder));
    if (!preorderProduct) {
        suggestionEl.innerHTML = '';
        return;
    }
    const normalize = (value) => String(value || '').trim().toLowerCase();
    const preorderNameNorm = normalize(preorderProduct.cartName || preorderProduct.title);
    const alreadyInCart = cart.some((item) => {
        const itemNorm = normalize(item && item.name);
        return itemNorm === preorderNameNorm || itemNorm === normalize(preorderProduct.title);
    });
    if (alreadyInCart) {
        suggestionEl.innerHTML = '';
        return;
    }

    const recommendationTitle = lang === 'ua' ? 'Рекомендуємо додати' : 'Recommended to add';
    const addBtnLabel = lang === 'ua' ? 'Додати' : 'Add';
    const preorderPrice = lang === 'ua'
        ? `${preorderProduct.priceUah}₴`
        : `${preorderProduct.priceUsd}€`;
    const preorderImage = preorderProduct.image || (Array.isArray(preorderProduct.gallery) ? preorderProduct.gallery[0] : '');
    const preorderLink = `/pages/product.html?product=${encodeURIComponent(String(preorderProduct.slug || ''))}`;

    suggestionEl.innerHTML = `
        <div class="cart-suggestion">
            <p class="cart-suggestion-label">${recommendationTitle}</p>
            <div class="cart-suggestion-card">
                <a class="cart-suggestion-link" href="${preorderLink}">
                    <img class="cart-suggestion-thumb" src="${preorderImage}" alt="${preorderProduct.title}">
                    <div>
                        <p class="cart-suggestion-title">${preorderProduct.title}</p>
                        <p class="cart-suggestion-price">${preorderPrice}</p>
                    </div>
                </a>
                <button class="buy-btn cart-suggestion-add-btn" onclick="addPreorderToCart('${String(preorderProduct.slug || '')}')">${addBtnLabel}</button>
            </div>
        </div>
    `;
}

    async function applyPromoCode(rawCode) {
    const lang = localStorage.getItem('preferred_lang') || 'ua';
    const normalizedCode = normalizePromoCode(rawCode);
    const emptyCartNotice = {
        text: lang === 'ua' ? 'Кошик порожній' : 'Cart is empty',
        type: 'error'
    };
    const isCartEmpty = cart.length === 0;

    if (!normalizedCode) {
        clearAppliedPromo();
        renderCart();
        return;
    }

    const currentPromo = getAppliedPromo();
    if (currentPromo.code === normalizedCode) {
        promoDraftCode = normalizedCode;
        promoNotice = isCartEmpty ? emptyCartNotice : { text: '', type: 'neutral' };
        renderCart();
        return;
    }

    try {
        const response = await fetch('/api/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'validatePromo', code: normalizedCode })
        });
        const payload = await response.json().catch(() => null);

        if (!response.ok || !payload?.valid) {
            clearAppliedPromo();
            promoDraftCode = normalizedCode;
            promoNotice = isCartEmpty ? emptyCartNotice : {
                text: lang === 'ua' ? 'Промокод не знайдено' : 'Promo code not found',
                type: 'error'
            };
            renderCart();
            return;
        }

        setAppliedPromo(normalizedCode, payload.discountPercent);
        promoNotice = isCartEmpty ? emptyCartNotice : {
            text: lang === 'ua' ? `Промокод ${normalizedCode} застосовано` : `Promo code ${normalizedCode} applied`,
            type: 'success'
        };
        renderCart();
    } catch (e) {
        promoDraftCode = normalizedCode;
        promoNotice = isCartEmpty ? emptyCartNotice : {
            text: lang === 'ua' ? 'Не вдалося перевірити промокод' : 'Failed to validate promo code',
            type: 'error'
        };
        renderCart();
    }
}

    function addPreorderToCart(slug) {
    const products = Array.isArray(window.PRODUCTS_DATA) ? window.PRODUCTS_DATA : [];
    const product = products.find((p) => String(p && p.slug ? p.slug : '') === String(slug || ''));
    if (!product) return;

    const normalize = (value) => String(value || '').trim().toLowerCase();
    const productName = String(product.cartName || product.title || '').trim();
    const alreadyInCart = cart.some((item) => normalize(item && item.name) === normalize(productName));
    if (alreadyInCart) {
        renderCart();
        return;
    }

    const sizeSelect = product.sizeId ? document.getElementById(product.sizeId) : null;
    const size = sizeSelect ? String(sizeSelect.value || '').trim() : 'ONE SIZE';
    cart.push({
        name: productName,
        uah: Number(product.priceUah) || 0,
        usd: Number(product.priceUsd) || 0,
        size: size || 'ONE SIZE'
    });
    saveCartToStorage();
    updateCartCount();
    renderCart();

    const lang = localStorage.getItem('preferred_lang') || 'ua';
    const msg = lang === 'ua' ? 'ДОДАНО В КОШИК 💀' : 'ADDED TO CART 💀';
    showToast(msg);
}

    // Новая функция для toggle FAQ
    function toggleFAQ() {
        const faqSection = document.getElementById('faqSection');
        const isOpen = faqSection.classList.toggle('faq-open');
        const faqBtn = document.querySelector('#cartModal .faq-btn');
        if (faqBtn) {
            faqBtn.classList.toggle('is-open', isOpen);
        }
    }

    function renderRegionSwitch(lang, mode = 'payment') {
        const isDelivery = mode === 'delivery';
        const activeRegion = isDelivery ? deliveryRegion : paymentRegion;
        const uaLabel = isDelivery
            ? (lang === 'ua' ? 'УКРАЇНА' : 'UKRAINE')
            : (lang === 'ua' ? 'ОПЛАТА ПО РЕКВІЗИТАМ' : 'BANK DETAILS');

        if (!monoPaymentsEnabled && !isDelivery && deliveryData?.region !== 'world') {
            return `
                <div class="region-switch">
                    <button class="region-btn active">${uaLabel}</button>
                </div>
            `;
        }

        const worldLabel = isDelivery ? 'WORLDWIDE' : (lang === 'ua' ? 'ШВИДКА ОПЛАТА' : 'QUICK PAYMENT');
        return `
            <div class="region-switch">
                <button class="region-btn ${activeRegion === 'ua' ? 'active' : ''}" onclick="setOrderRegion('ua', '${mode}')">${uaLabel}</button>
                <button class="region-btn ${activeRegion === 'world' ? 'active' : ''}" onclick="setOrderRegion('world', '${mode}')">${worldLabel}</button>
            </div>
        `;
    }

    function setOrderRegion(region, mode = orderStep) {
        if (mode === 'payment') {
            if (paymentRegion !== region) {
                clearPaymentScreenshot();
            }
            paymentRegion = monoPaymentsEnabled ? region : 'ua';
            renderOrderPayment();
        } else if (mode === 'delivery') {
            deliveryRegion = region;
            writeOrderRegionPreference(region);
            renderDeliveryForm();
        }
    }

    function renderWorldPaymentMethodSwitch() {
        return `
            <div class="region-switch world-payment-method-switch">
                <button class="region-btn ${worldPaymentMethod === 'euro' ? 'active' : ''}" onclick="setWorldPaymentMethod('euro')">EURO</button>
                <button class="region-btn ${worldPaymentMethod === 'swift' ? 'active' : ''}" onclick="setWorldPaymentMethod('swift')">SWIFT</button>
                <button class="region-btn ${worldPaymentMethod === 'usd' ? 'active' : ''}" onclick="setWorldPaymentMethod('usd')">USD</button>
            </div>
        `;
    }

    function setWorldPaymentMethod(method) {
        worldPaymentMethod = ['swift', 'usd'].includes(method) ? method : 'euro';
        renderOrderPayment();
    }

    function renderOrderPayment() {
        const lang = localStorage.getItem('preferred_lang') || 'ua';
        const isWorldOrder = deliveryData?.region === 'world';
        const isWorldPayment = isWorldOrder && paymentRegion === 'world';
        const shouldAnimateStep = lastAnimatedOrderStep !== 'payment';
        lastAnimatedOrderStep = 'payment';
        orderStep = 'payment';
        if (!monoPaymentsEnabled && !isWorldOrder) {
            paymentRegion = 'ua';
        }

        const itemSubtotal = cart.reduce((sum, i) => sum + (isWorldOrder ? i.usd : (lang === 'ua' ? i.uah : i.usd)), 0);
        const promoPricing = getPromoPricing(itemSubtotal);
        const itemTotal = promoPricing.total;
        const normalizedWorldCountry = String(deliveryData?.data?.country || '').trim().toLowerCase();
        const switzerlandCountries = new Set(['switzerland', 'швейцарія']); const ukCountries = new Set(['united kingdom', 'great britain', 'великобританія', 'велика британія']);
        const specialWorldCountries = new Set(['slovakia', 'slovak republic', 'словаччина', 'germany', 'німеччина', 'poland', 'польща']);
        const shippingBase = switzerlandCountries.has(normalizedWorldCountry) ? 37 : (ukCountries.has(normalizedWorldCountry) ? 30 : (specialWorldCountries.has(normalizedWorldCountry) ? 20 : 30));
        const shippingStep = Math.floor(Math.max(0, cart.length - 1) / 3) * 5;
        const shippingTotal = isWorldPayment ? shippingBase + shippingStep : 0;
        const total = isWorldPayment ? itemTotal + shippingTotal : itemTotal;
        const currency = isWorldOrder ? '€' : (lang === 'ua' ? '₴' : '€');

        const t = {
            title: lang === 'ua' ? 'ПОВНА ОПЛАТА' : 'FULL PAYMENT',
            sum: lang === 'ua' ? 'Сума до сплати' : 'Total Amount',
            screenshot: lang === 'ua' ? "ДОДАТИ СКРІНШОТ ОПЛАТИ (ОБОВ'ЯЗКОВО):" : "ADD PAYMENT SCREENSHOT (REQUIRED):",
            btn: lang === 'ua' ? 'Я ОПЛАТИВ' : 'I PAID',
            monoHint: lang === 'ua'
                ? 'Оплата карткою через mono (Google Pay / Apple Pay).'
                : 'Card payment via mono (Google Pay / Apple Pay).',
            monoBtn: lang === 'ua' ? 'ШВИДКА ОПЛАТА' : 'QUICK PAYMENT',
            monoBtnLoading: lang === 'ua' ? 'ФОРМУЮ MONO ПЛАТІЖ...' : 'PREPARING MONO CHECKOUT...'
        };

        if (isWorldPayment) {
            t.title = 'WORLDWIDE PAYMENT';
            t.screenshot = lang === 'ua' ? 'ДОДАТИ СКРІНШОТ ОПЛАТИ:' : 'ADD PAYMENT SCREENSHOT:';
            t.btn = lang === 'ua' ? 'Я ОПЛАТИВ' : 'I PAID';
            t.goodsPrice = lang === 'ua' ? 'Ціна за товар' : 'Product Price';
            t.shippingPrice = lang === 'ua' ? 'Ціна за доставку' : 'Shipping Price';
        }

        const regionSwitch = isWorldOrder ? '' : renderRegionSwitch(lang, 'payment');

        let paymentBlock = '';
        if (paymentRegion === 'ua') {
            const ibanText = lang === 'ua' ? '🪙 ФОП РАХУНОК (IBAN):' : '🪙 FOP ACCOUNT (IBAN):';
            const cardText = lang === 'ua' ? '💳 КАРТКА ФОП:' : '💳 FOP CARD:';
            const edrpouText = lang === 'ua' ? '🔢 ЄДРПОУ:' : '🔢 EDRPOU:';
            const fopText = lang === 'ua' ? '👤 ФОП:' : '👤 FOP:';
            const fopName = lang === 'ua' ? 'Максимова Анна Олегівна' : 'Maksimova Anna Olegivna';

            paymentBlock = `
                <div class="order-payment-card">
                    <div class="order-payment-field">
                        <span class="order-payment-label">${ibanText}</span>
                        <div class="copy-line"><b>UA623220010000026000380041193</b> <button class="mini-copy-btn" onclick="copyVal('UA623220010000026000380041193')">Copy</button></div>
                    </div>

                    <div class="order-payment-field">
                        <span class="order-payment-label">${cardText}</span>
                        <div class="copy-line"><b>5408810042693969</b> <button class="mini-copy-btn" onclick="copyVal('5408810042693969')">Copy</button></div>
                    </div>

                    <div class="order-payment-field">
                        <span class="order-payment-label">${edrpouText}</span>
                        <div class="copy-line"><b>3952509287</b> <button class="mini-copy-btn" onclick="copyVal('3952509287')">Copy</button></div>
                    </div>

                    <div class="order-payment-field">
                        <span class="order-payment-label">${fopText}</span>
                        <div class="copy-line"><b>${fopName}</b> <button class="mini-copy-btn" onclick="copyVal('${fopName}')">Copy</button></div>
                        <div class="order-payment-note">
                            У описі платежу вкажіть: сплата за товар.
                        </div>
                    </div>

                    <div class="order-payment-total-row">
                        <span class="order-payment-total-label">💰 ${t.sum}</span>
                        <span class="order-payment-total-value">${total}${currency}</span>
                    </div>
                </div>
            `;
        } else {
            if (isWorldPayment) {
                const paymentMethodSwitch = renderWorldPaymentMethodSwitch();
                const euroDetails = `
                    <div class="order-payment-subtitle">
                        ${lang === 'ua' ? 'Картка для оплати в євро' : 'Card for euro payments'}
                    </div>
                    <div class="order-payment-field">
                        <span class="order-payment-label">🏦 IBAN:</span>
                        <div class="copy-line"><b>GB91CLJU00997192141301</b> <button class="mini-copy-btn" onclick="copyVal('GB91CLJU00997192141301')">Copy</button></div>
                        <button type="button" class="order-hint-link" onclick="showWorldwideIbanHint()">${lang === 'ua' ? 'Замало цифр?' : 'Too few digits?'}</button>
                    </div>
                    <div class="order-payment-field">
                        <span class="order-payment-label">🔐 BIC code:</span>
                        <div class="copy-line"><b>CLJUGB21</b> <button class="mini-copy-btn" onclick="copyVal('CLJUGB21')">Copy</button></div>
                    </div>
                    <div class="order-payment-field">
                        <span class="order-payment-label">👤 Receiver:</span>
                        <div class="copy-line"><b>MAKSYMOVA ANNA</b> <button class="mini-copy-btn" onclick="copyVal('MAKSYMOVA ANNA')">Copy</button></div>
                        <div class="order-payment-subnote">${lang === 'ua' ? 'Країна отримувача: Великобританія' : 'Receiver country: United Kingdom'}</div>
                    </div>
                `;
                const swiftAddress = '61001, Ukraine, reg. Kharkivska, c. Kharkiv, st. Bohdana Khmelnytskoho, build 32, fl. 409';
                const swiftDetails = `
                    <div class="order-payment-subtitle">
                        SWIFT
                    </div>
                    <div class="order-payment-field">
                        <span class="order-payment-label">🏦 IBAN:</span>
                        <div class="copy-line"><b>UA0432200100000026001380034831</b> <button class="mini-copy-btn" onclick="copyVal('UA0432200100000026001380034831')">Copy</button></div>
                    </div>
                    <div class="order-payment-field">
                        <span class="order-payment-label">🔐 SWIFT / BIC Code:</span>
                        <div class="copy-line"><b>UNJSUAUKXXX</b> <button class="mini-copy-btn" onclick="copyVal('UNJSUAUKXXX')">Copy</button></div>
                    </div>
                    <div class="order-payment-field">
                        <span class="order-payment-label">👤 Receiver:</span>
                        <div class="copy-line"><b>PE MAKSYMOVA ANNA</b> <button class="mini-copy-btn" onclick="copyVal('PE MAKSYMOVA ANNA')">Copy</button></div>
                    </div>
                    <div class="order-payment-field">
                        <span class="order-payment-label">📍 Address:</span>
                        <div class="copy-line"><b>${swiftAddress}</b> <button class="mini-copy-btn" onclick="copyVal('${swiftAddress}')">Copy</button></div>
                    </div>
                `;
                const usdDetails = `
                    <div class="order-payment-subtitle">
                        USD
                    </div>
                    <div class="order-payment-field">
                        <span class="order-payment-label">🏦 IBAN:</span>
                        <div class="copy-line"><b>UA793220010000026000380051848</b> <button class="mini-copy-btn" onclick="copyVal('UA793220010000026000380051848')">Copy</button></div>
                    </div>
                    <div class="order-payment-field">
                        <span class="order-payment-label">🔐 SWIFT / BIC Code:</span>
                        <div class="copy-line"><b>UNJSUAUKXXX</b> <button class="mini-copy-btn" onclick="copyVal('UNJSUAUKXXX')">Copy</button></div>
                    </div>
                    <div class="order-payment-field">
                        <span class="order-payment-label">👤 Receiver:</span>
                        <div class="copy-line"><b>PE MAKSYMOVA ANNA</b> <button class="mini-copy-btn" onclick="copyVal('PE MAKSYMOVA ANNA')">Copy</button></div>
                    </div>
                    <div class="order-payment-field">
                        <span class="order-payment-label">📍 Address:</span>
                        <div class="copy-line"><b>${swiftAddress}</b> <button class="mini-copy-btn" onclick="copyVal('${swiftAddress}')">Copy</button></div>
                    </div>
                `;
                const worldwideDetailsByMethod = {
                    euro: euroDetails,
                    swift: swiftDetails,
                    usd: usdDetails
                };
                const activeWorldwideDetails = worldwideDetailsByMethod[worldPaymentMethod] || euroDetails;

                paymentBlock = `
                    <div class="order-payment-card">
                        ${paymentMethodSwitch}
                        ${activeWorldwideDetails}
                        <div class="order-payment-breakdown">
                            <div class="order-payment-breakdown-row">
                                <span>🛒 ${t.goodsPrice}</span>
                                <b>${itemTotal}${currency}</b>
                            </div>
                            <div class="order-payment-breakdown-row">
                                <span>🚚 ${t.shippingPrice}</span>
                                <b>${shippingTotal}${currency}</b>
                            </div>
                        </div>
                        <div class="order-payment-note">
                            ${lang === 'ua' ? 'У описі платежу вкажіть: платіж за товар.' : 'In the payment description, specify: payment for the product.'}
                        </div>
                        <div class="order-payment-total-row">
                            <span class="order-payment-total-label">💰 ${t.sum}</span>
                            <span class="order-payment-total-value">${total}${currency}</span>
                        </div>
                        <p class="order-payment-support-note">
                            ${lang === 'ua'
                                ? 'Якщо хочете уточнити або не згодні з вартістю доставки, напишіть у <a href="https://t.me/Hardcore_Division_bot" target="_blank">підтримку</a>.'
                                : 'If you want to clarify the shipping cost or disagree with it, contact <a href="https://t.me/Hardcore_Division_bot" target="_blank">support</a>.'}
                        </p>
                    </div>
                `;
            } else {
            paymentBlock = `
                <div class="order-payment-card">
                    <p class="order-mono-hint">${t.monoHint}</p>
                    <button class="buy-btn order-primary-btn" id="monoCheckoutBtn" onclick="startMonoCheckout()">${t.monoBtn}</button>
                    <div class="order-payment-total-row">
                        <span class="order-payment-total-label">💰 ${t.sum}</span>
                        <span class="order-payment-total-value">${total}${currency}</span>
                    </div>
                </div>
            `;
            }
        }

        document.getElementById('orderModalContent').innerHTML = `
            <div class="close-btn order-close-btn" onclick="closeOrderForm()" aria-label="Close">&#10005;</div>
            <div class="order-modal-header order-step-3${shouldAnimateStep ? ' is-entering' : ''}">
                <div class="order-modal-title-group">
                    <span class="order-modal-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <rect x="2" y="5" width="20" height="14" rx="1"></rect>
                            <line x1="2" y1="10" x2="22" y2="10"></line>
                        </svg>
                    </span>
                    <h2 class="order-modal-title">${t.title}</h2>
                    <span class="order-step-badge">3</span>
                </div>
            </div>
            ${regionSwitch}
            ${paymentBlock}

            ${(paymentRegion === 'ua' || isWorldPayment) ? `
                <div class="order-screenshot-box">
                     <label class="order-screenshot-label" for="orderScreenshot">${t.screenshot}</label>
                     <input type="file" id="orderScreenshot" class="order-screenshot-input" accept="image/*" onchange="handleFileSelect(event)">
                </div>
                <button class="buy-btn order-primary-btn" id="payBtn" style="margin-top:16px; opacity: 0.5;" onclick="finalizeOrder()" disabled>${t.btn}</button>
            ` : ''}
        `;
        if (paymentRegion === 'ua') {
            const copyLines = Array.from(document.querySelectorAll('#orderModalContent .copy-line'));
            const paymentDescriptionHint = copyLines.length ? copyLines[copyLines.length - 1].nextElementSibling : null;
            if (paymentDescriptionHint) {
                paymentDescriptionHint.style.color = 'var(--blood)';
                paymentDescriptionHint.innerText = lang === 'ua'
                    ? 'У описі платежу вкажіть: платіж за товар.'
                    : 'In the payment description, specify: payment for the product.';
            }
        }
        document.getElementById('orderModal').style.display = 'flex';

        const payBtn = document.getElementById('payBtn');
        if (paymentScreenshot && payBtn) {
            payBtn.disabled = false;
            payBtn.style.opacity = '1';
            payBtn.style.background = '#39ff14';
        }
    }

    function openOrderForm() {
        const lang = localStorage.getItem('preferred_lang') || 'ua';
        if (cart.length === 0) return showToast(lang === 'ua' ? 'КОШИК ПОРОЖНІЙ!' : 'CART IS EMPTY!');
        clearPaymentScreenshot();
        document.getElementById('cartModal').style.display = 'none';

        lastAnimatedOrderStep = null;
        orderStep = 'delivery';
        const draft = restoreOrderDraft();
        deliveryRegion = draft ? draft.region : readOrderRegionPreference();
        paymentRegion = 'ua';
        if (!draft) {
            deliveryData = null;
        }
        renderDeliveryForm();
    }

    function compressImageDataUrl(dataUrl, maxSize, quality) {
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                const maxDim = Math.max(img.width, img.height);
                const scale = maxDim > maxSize ? (maxSize / maxDim) : 1;
                const targetW = Math.round(img.width * scale);
                const targetH = Math.round(img.height * scale);

                const canvas = document.createElement('canvas');
                canvas.width = targetW;
                canvas.height = targetH;
                const ctx = canvas.getContext('2d');
                if (!ctx) return resolve(dataUrl);

                try {
                    // JPEG does not support transparency; fill background to avoid black frames.
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, targetW, targetH);
                    ctx.drawImage(img, 0, 0, targetW, targetH);

                    const compressed = canvas.toDataURL('image/jpeg', quality);
                    resolve(compressed);
                } catch (e) {
                    resolve(dataUrl);
                }
            };
            img.onerror = () => resolve(dataUrl);
            img.src = dataUrl;
        });
    }

    function handleFileSelect(event) {
    const file = event.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = async (e) => { 
            const original = e.target.result;
            paymentScreenshot = await compressImageDataUrl(original, 1280, 0.75);
            // Включаем кнопку и возвращаем ей яркость
            const payBtn = document.getElementById('payBtn');
            if(payBtn) {
                payBtn.disabled = false;
                payBtn.style.opacity = '1';
                payBtn.style.background = 'var(--blood)';
            }
        };
        reader.readAsDataURL(file);
    }
}

    function renderDeliveryForm() {
        const lang = localStorage.getItem('preferred_lang') || 'ua';
        const shouldAnimateStep = lastAnimatedOrderStep !== 'delivery';
        lastAnimatedOrderStep = 'delivery';
        orderStep = 'delivery';

        const t = {
            title: lang === 'ua' ? 'ДОСТАВКА' : 'DELIVERY',
            fio: lang === 'ua' ? 'ПІБ' : 'Full Name',
            phone: '+38 (0__) ___-__-__',
            np: lang === 'ua' ? 'Місто та № відділення НП' : 'City & Nova Poshta Dept',
            tg: lang === 'ua' ? "Ваш Telegram / коментар (необов'язково)" : "Your Telegram / comment (optional)",
            btn: lang === 'ua' ? 'ДАЛІ ДО ОПЛАТИ' : 'NEXT: PAYMENT',
            worldInfo: lang === 'ua'
                ? 'Для замовлення в іншу країну зверніться в Telegram-бот для уточнення замовлення:'
                : 'For orders to another country, contact our Telegram bot to clarify order details:',
            worldBtn: lang === 'ua' ? 'НАПИСАТИ В TELEGRAM' : 'CONTACT IN TELEGRAM'
        };

        const regionSwitch = renderRegionSwitch(lang, 'delivery');

        const uaFields = `
            <input type="text" id="orderFIO" placeholder="${t.fio}">
            <input type="text" id="orderPhone" placeholder="${t.phone}">
            <input type="text" id="orderNP" placeholder="${t.np}">
            <input type="text" id="orderTG" placeholder="${t.tg}" maxlength="100">
        `;

        const worldCountries = [
            { ua: 'Австрія', eng: 'Austria' },
            { ua: 'Бельгія', eng: 'Belgium' }, { ua: 'Великобританія', eng: 'United Kingdom' },
            { ua: 'Болгарія', eng: 'Bulgaria' },
            { ua: 'Хорватія', eng: 'Croatia' },
            { ua: 'Кіпр', eng: 'Cyprus' },
            { ua: 'Чехія', eng: 'Czech Republic' },
            { ua: 'Данія', eng: 'Denmark' },
            { ua: 'Естонія', eng: 'Estonia' },
            { ua: 'Фінляндія', eng: 'Finland' },
            { ua: 'Франція', eng: 'France' },
            { ua: 'Німеччина', eng: 'Germany' },
            { ua: 'Греція', eng: 'Greece' },
            { ua: 'Угорщина', eng: 'Hungary' },
            { ua: 'Ірландія', eng: 'Ireland' },
            { ua: 'Італія', eng: 'Italy' },
            { ua: 'Латвія', eng: 'Latvia' },
            { ua: 'Литва', eng: 'Lithuania' },
            { ua: 'Люксембург', eng: 'Luxembourg' },
            { ua: 'Мальта', eng: 'Malta' },
            { ua: 'Нідерланди', eng: 'Netherlands' },
            { ua: 'Польща', eng: 'Poland' },
            { ua: 'Португалія', eng: 'Portugal' },
            { ua: 'Румунія', eng: 'Romania' },
            { ua: 'Словаччина', eng: 'Slovakia' },
            { ua: 'Словенія', eng: 'Slovenia' },
            { ua: 'Іспанія', eng: 'Spain' },
            { ua: 'Швейцарія', eng: 'Switzerland' },
            { ua: 'Швеція', eng: 'Sweden' },
            { ua: 'США', eng: 'United States' },
            { ua: 'Канада', eng: 'Canada' }
        ];
        const worldCountryOptions = worldCountries.map((country) => {
            const label = lang === 'ua' ? country.ua : country.eng;
            return `<option value="${label}">${label}</option>`;
        }).join('');

        const worldFields = `
            <select id="orderWorldCountry">
                <option value="" disabled selected hidden>${lang === 'ua' ? 'Країна' : 'Country'}</option>
                ${worldCountryOptions}
            </select>
            <input type="text" id="orderWorldRegion" placeholder="${lang === 'ua' ? 'Штат/регіон' : 'State / Region'}">
            <input type="text" id="orderWorldPostal" placeholder="${lang === 'ua' ? 'Поштовий індекс' : 'Postal Code'}">
            <input type="text" id="orderWorldCity" placeholder="${lang === 'ua' ? 'Населений пункт' : 'Locality'}">
            <input type="text" id="orderWorldPhone" placeholder="${lang === 'ua' ? 'Мобільний номер місцевого оператора' : 'Local Mobile Number'}">
            <input type="text" id="orderWorldName" placeholder="${lang === 'ua' ? 'ПІБ латиницею' : 'Full Name (Latin)'}">
            <input type="email" id="orderWorldEmail" placeholder="${lang === 'ua' ? 'Email на Gmail' : 'Gmail Address'}">
            <input type="text" id="orderWorldTelegram" placeholder="${lang === 'ua' ? 'Ваш @Telegram юзер' : 'Your @Telegram username'}" maxlength="100">
            <input type="text" id="orderWorldPostOffice" placeholder="${lang === 'ua' ? 'Адреса і номер відділення пошти' : 'Post Office Address and Branch Number'}">
            <input type="text" id="orderWorldResidence" placeholder="${lang === 'ua' ? 'Адреса фактичного проживання' : 'Residential Address'}">
            <button class="buy-btn order-primary-btn" id="confirmWorldBtn" onclick="proceedToPayment()">${lang === 'ua' ? 'ДАЛІ ДО ОПЛАТИ' : 'NEXT: PAYMENT'}</button>
        `;

        document.getElementById('orderModalContent').innerHTML = `
            <div class="close-btn order-close-btn" onclick="closeOrderForm()" aria-label="Close">&#10005;</div>
            <div class="order-modal-header order-step-2${shouldAnimateStep ? ' is-entering' : ''}">
                <div class="order-modal-title-group">
                    <span class="order-modal-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <rect x="1" y="3" width="15" height="13"></rect>
                            <polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon>
                            <circle cx="5.5" cy="18.5" r="2.5"></circle>
                            <circle cx="18.5" cy="18.5" r="2.5"></circle>
                        </svg>
                    </span>
                    <h2 class="order-modal-title">${t.title}</h2>
                    <span class="order-step-badge">2</span>
                </div>
            </div>
            ${regionSwitch}
            <div class="order-form">
                ${deliveryRegion === 'ua' ? uaFields : worldFields}
                ${deliveryRegion === 'ua' ? `<button class="buy-btn order-primary-btn" id="confirmBtn" onclick="proceedToPayment()">${t.btn}</button>` : ''}
            </div>
        `;
        document.getElementById('orderModal').style.display = 'flex';

        // Добавляем маску для номера телефона
        const phoneInput = document.getElementById('orderPhone');
        if (phoneInput && deliveryRegion === 'ua') {
            phoneInput.addEventListener('input', function(e) {
                let el = e.target;
                if (!el.value) return;

                let digits = el.value.replace(/\D/g, '');
                
                if (digits.startsWith('380')) digits = digits.substring(3);
                else if (digits.startsWith('38')) digits = digits.substring(2);
                else if (digits.startsWith('0')) digits = digits.substring(1);
                
                if (digits.length === 0) {
                    if (!el.value.startsWith('+')) {
                        el.value = '+38 (0';
                        return;
                    }
                    if (el.value.length < 6) {
                        el.value = '';
                        return;
                    }
                }
                
                let match = digits.match(/^(\d{0,2})(\d{0,3})(\d{0,2})(\d{0,2})/);
                if (!match) {
                    el.value = '';
                    return;
                }
                
                
                let out = '+38 (0';
                if (match[1]) out += match[1];
                if (match[2]) out += ') ' + match[2];
                if (match[3]) out += '-' + match[3];
                if (match[4]) out += '-' + match[4];
                
                el.value = out;
                persistOrderDraft('delivery');
            });
        }

        const draft = readOrderDraft();
        if (draft && deliveryRegion === 'ua') {
            const fioInput = document.getElementById('orderFIO');
            const npInput = document.getElementById('orderNP');
            const tgInput = document.getElementById('orderTG');
            if (fioInput && draft.delivery.uaFio) fioInput.value = draft.delivery.uaFio;
            if (phoneInput && draft.delivery.uaPhone) phoneInput.value = draft.delivery.uaPhone;
            if (npInput && draft.delivery.np) npInput.value = draft.delivery.np;
            if (tgInput && draft.delivery.tg) tgInput.value = draft.delivery.tg;
        }

        if (draft && deliveryRegion === 'world') {
            const worldCountryInput = document.getElementById('orderWorldCountry');
            const worldRegionInput = document.getElementById('orderWorldRegion');
            const worldPostalInput = document.getElementById('orderWorldPostal');
            const worldCityInput = document.getElementById('orderWorldCity');
            const worldPhoneInput = document.getElementById('orderWorldPhone');
            const worldNameInput = document.getElementById('orderWorldName');
            const worldEmailInput = document.getElementById('orderWorldEmail');
            const worldTelegramInput = document.getElementById('orderWorldTelegram');
            const worldPostOfficeInput = document.getElementById('orderWorldPostOffice');
            const worldResidenceInput = document.getElementById('orderWorldResidence');

            if (worldCountryInput && draft.delivery.country) worldCountryInput.value = draft.delivery.country;
            if (worldRegionInput && draft.delivery.regionName) worldRegionInput.value = draft.delivery.regionName;
            if (worldPostalInput && draft.delivery.postalCode) worldPostalInput.value = draft.delivery.postalCode;
            if (worldCityInput && draft.delivery.city) worldCityInput.value = draft.delivery.city;
            if (worldPhoneInput && draft.delivery.worldPhone) worldPhoneInput.value = draft.delivery.worldPhone;
            if (worldNameInput && draft.delivery.worldFio) worldNameInput.value = draft.delivery.worldFio;
            if (worldEmailInput && draft.delivery.email) worldEmailInput.value = draft.delivery.email;
            if (worldTelegramInput && draft.delivery.worldTg) worldTelegramInput.value = draft.delivery.worldTg;
            if (worldPostOfficeInput && draft.delivery.postOfficeAddress) worldPostOfficeInput.value = draft.delivery.postOfficeAddress;
            if (worldResidenceInput && draft.delivery.residenceAddress) worldResidenceInput.value = draft.delivery.residenceAddress;
        }

        ['orderFIO', 'orderNP', 'orderTG'].forEach((fieldId) => {
            const field = document.getElementById(fieldId);
            if (!field) return;
            field.addEventListener('input', () => persistOrderDraft('delivery'));
        });

        ['orderWorldCountry', 'orderWorldRegion', 'orderWorldPostal', 'orderWorldCity', 'orderWorldPhone', 'orderWorldName', 'orderWorldEmail', 'orderWorldTelegram', 'orderWorldPostOffice', 'orderWorldResidence'].forEach((fieldId) => {
            const field = document.getElementById(fieldId);
            if (!field) return;
            field.addEventListener('input', () => persistOrderDraft('delivery'));
        });

        if (phoneInput) {
            phoneInput.addEventListener('change', () => persistOrderDraft('delivery'));
        }

        persistOrderDraft('delivery');
    }

    function proceedToPayment() {
        const lang = localStorage.getItem('preferred_lang') || 'ua';
        const msgErrUa = lang === 'ua' ? 'ПЕРЕВІРТЕ ДАНІ ТА НОМЕР!' : 'CHECK DATA & NUMBER!';

        if (deliveryRegion === 'world') {
            const country = String(document.getElementById('orderWorldCountry')?.value || '').trim();
            const regionName = String(document.getElementById('orderWorldRegion')?.value || '').trim();
            const postalCode = String(document.getElementById('orderWorldPostal')?.value || '').trim();
            const city = String(document.getElementById('orderWorldCity')?.value || '').trim();
            const phone = String(document.getElementById('orderWorldPhone')?.value || '').trim();
            const fio = String(document.getElementById('orderWorldName')?.value || '').trim();
            const email = String(document.getElementById('orderWorldEmail')?.value || '').trim();
            const worldTg = String(document.getElementById('orderWorldTelegram')?.value || '').trim().slice(0, 100);
            const postOfficeAddress = String(document.getElementById('orderWorldPostOffice')?.value || '').trim();
            const residenceAddress = String(document.getElementById('orderWorldResidence')?.value || '').trim();
            const isGmail = /@gmail\.com$/i.test(email);

            if (!country || !regionName || !postalCode || !city || !phone || !fio || !email || !worldTg || !postOfficeAddress || !residenceAddress) {
                return showToast(lang === 'ua' ? 'ЗАПОВНІТЬ УСІ ПОЛЯ WORLDWIDE ДОСТАВКИ!' : 'FILL IN WORLDWIDE DELIVERY DETAILS!');
            }

            if (!isGmail) {
                return showToast(lang === 'ua' ? 'ВИКОРИСТОВУЙТЕ GMAIL-АДРЕСУ!' : 'USE A GMAIL ADDRESS!');
            }

            deliveryData = {
                region: 'world',
                data: {
                    fio,
                    phone,
                    tg: worldTg,
                    worldTg,
                    country,
                    regionName,
                    city,
                    address: residenceAddress,
                    postalCode,
                    email,
                    postOfficeAddress,
                    residenceAddress
                }
            };

            paymentRegion = 'world';
            persistOrderDraft('payment');
            renderOrderPayment();
            return;
        }

        const fio = document.getElementById('orderFIO').value;
        const phoneRaw = document.getElementById('orderPhone').value;
        const phoneDigits = phoneRaw.replace(/\D/g, '');
        const np = document.getElementById('orderNP').value;
        const tg = String(document.getElementById('orderTG').value || '').trim().slice(0, 100);

        if (!fio || phoneDigits.length < 10 || !np) return showToast(msgErrUa);

        deliveryData = {
            region: deliveryRegion,
            data: { fio, phone: '+' + phoneDigits, np, tg }
        };

        paymentRegion = 'ua';
        persistOrderDraft('payment');

        renderOrderPayment();
    }

    async function startMonoCheckout() {
        const lang = localStorage.getItem('preferred_lang') || 'ua';
        const btn = document.getElementById('monoCheckoutBtn');

        const msgNeedDelivery = lang === 'ua' ? 'СПОЧАТКУ ЗАПОВНІТЬ ДОСТАВКУ!' : 'FILL DELIVERY FIRST!';
        const msgPreparing = lang === 'ua' ? 'ФОРМУЮ MONO ПЛАТІЖ...' : 'PREPARING MONO CHECKOUT...';
        const msgAction = lang === 'ua' ? 'ШВИДКА ОПЛАТА' : 'QUICK PAYMENT';
        const msgFail = lang === 'ua' ? 'НЕ ВДАЛОСЯ ВІДКРИТИ MONO' : 'FAILED TO OPEN MONO';

        const hasDeliveryData = Boolean(
            deliveryData &&
            deliveryData.data &&
            String(deliveryData.data.fio || '').trim() &&
            String(deliveryData.data.phone || '').trim() &&
            String(deliveryData.data.np || '').trim()
        );

        if (!hasDeliveryData) {
            showToast(msgNeedDelivery);
            renderDeliveryForm();
            return;
        }

        const subtotal = cart.reduce((sum, i) => sum + i.uah, 0);
        const promoPricing = getPromoPricing(subtotal);
        const total = promoPricing.total;
        if (!Number.isFinite(total) || total <= 0) {
            return showToast(lang === 'ua' ? 'КОШИК ПОРОЖНІЙ!' : 'CART IS EMPTY!');
        }

        if (btn) {
            btn.disabled = true;
            btn.innerText = msgPreparing;
        }

        try {
            const shippingRaw = String(deliveryData?.data?.np || '').trim();
            const city = shippingRaw.split(',')[0].split('в„–')[0].trim() || '-';
            const items = buildOrderItemsPayload('ua');
            const orderVisualItems = buildOrderTelegramVisualItems('ua');
            const financeSummary = buildOrderFinanceSummary();

            const response = await fetch('/api/payments/mono/create', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({
                    amount: total,
                    currency: 'UAH',
                    description: `Hardcore Division order (${cart.length} items)`,
                    redirectUrl: window.location.href.split('#')[0],
                    customer: {
                        fio: String(deliveryData?.data?.fio || '').trim(),
                        phone: String(deliveryData?.data?.phone || '').trim(),
                        city,
                        delivery: shippingRaw || '-',
                        tg: String(deliveryData?.data?.tg || '').trim()
                    },
                    items,
                    orderItems: orderVisualItems,
                    financeSummary,
                    promo: promoPricing.discountAmount > 0
                        ? {
                            code: promoPricing.code,
                            discountPercent: promoPricing.discountPercent,
                            discountAmount: promoPricing.discountAmount
                        }
                        : null
                })
            });

            const payload = await response.json().catch(() => null);
            if (!response.ok || (!payload?.pageUrl && !payload?.appUrl)) {
                throw new Error(payload?.error || 'Mono create error');
            }

            window.location.href = payload.pageUrl || payload.appUrl;
        } catch (e) {
            showToast(msgFail);
            if (btn) {
                btn.disabled = false;
                btn.innerText = msgAction;
            }
        }
    }

    function closeOrderForm() { 
        clearPaymentScreenshot();
        clearAppliedPromo();
        lastAnimatedOrderStep = null;
        document.getElementById('orderModal').style.display = 'none'; 
        persistOrderDraft();
        renderCart();
    }

    function renderOrderSuccess(source = 'order') {
        const lang = localStorage.getItem('preferred_lang') || 'ua';
        orderStep = 'success';

        const t = {
            title: lang === 'ua' ? 'ОПЛАТА УСПІШНА' : 'PAYMENT SUCCESS',
            text: lang === 'ua'
                ? (source === 'mono'
                    ? 'Оплату успішно підтверджено через mono. Очікуйте відправку протягом 5 робочих днів.'
                    : 'Замовлення успішно оформлено. Очікуйте відправку протягом 5 робочих днів.')
                : (source === 'mono'
                    ? 'Payment has been successfully confirmed via mono. Please expect shipping within 5 business days.'
                    : 'Order successfully placed. Please expect shipping within 5 business days.'),
            questions: lang === 'ua' ? 'З усіх питань:' : 'For any questions:',
            btn: lang === 'ua' ? 'ЗАКРИТИ' : 'CLOSE'
        };

        document.getElementById('orderModalContent').innerHTML = `
            <div class="close-btn order-close-btn" onclick="closeOrderForm()" aria-label="Close">&#10005;</div>
            <div class="order-modal-header order-step-done">
                <div class="order-modal-title-group">
                    <span class="order-modal-icon order-modal-icon-success" aria-hidden="true">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                            <polyline points="20 6 9 17 4 12"></polyline>
                        </svg>
                    </span>
                    <h2 class="order-modal-title">${t.title}</h2>
                </div>
            </div>
            <div class="order-success-card">
                <p class="order-success-text">${t.text}</p>
                <p class="order-success-support">${t.questions} <a href="https://t.me/Hardcore_Division_bot" target="_blank">@Hardcore_Division_bot</a></p>
            </div>
            <button class="buy-btn order-primary-btn" style="margin-top:16px;" onclick="closeOrderForm()">${t.btn}</button>
        `;
        document.getElementById('orderModal').style.display = 'flex';
        persistOrderDraft('payment');
    }

    async function finalizeOrder() {
        const lang = localStorage.getItem('preferred_lang') || 'ua';
        const btn = document.getElementById('payBtn');
        const isWorldwideOrder = paymentRegion === 'world' && deliveryData?.region === 'world';

        const msgErrUa = lang === 'ua' ? 'ПЕРЕВІРТЕ ДАНІ ТА НОМЕР!' : 'CHECK DATA & NUMBER!';
        const msgNeedScreenshot = lang === 'ua' ? 'ДОДАЙ СКРІНШОТ!' : 'ADD SCREENSHOT!';
        const msgNeedDelivery = lang === 'ua' ? 'СПОЧАТКУ ЗАПОВНІТЬ ДОСТАВКУ!' : 'FILL DELIVERY FIRST!';
        const msgWait = lang === 'ua' ? 'ВІДПРАВКА...' : 'SENDING...';
        const msgSuccess = lang === 'ua' ? 'ЗАМОВЛЕННЯ ПРИЙНЯТО! 🩸' : 'ORDER RECEIVED! 🩸';
        const msgFail = lang === 'ua' ? 'ПОМИЛКА ВІДПРАВКИ!' : 'SENDING ERROR!';
        const payLabel = lang === 'ua' ? 'Я ОПЛАТИВ' : 'I PAID';
        const msgHistoryFail = lang === 'ua'
            ? 'Не вдалося зберегти замовлення в історії. Спробуйте ще раз.'
            : 'Failed to save order history. Please try again.';
        const msgTelegramWarn = lang === 'ua'
            ? 'Замовлення збережено в історії, але повідомлення оператору не надіслано.'
            : 'Order was saved to history, but operator notification failed.';

        if (paymentRegion !== 'ua' && !isWorldwideOrder) {
            return showToast(lang === 'ua'
                ? 'Для цього методу використовуйте mono checkout.'
                : 'Use mono checkout for this method.');
        }

        if (!paymentScreenshot) return showToast(msgNeedScreenshot);
        if (!deliveryData || (isWorldwideOrder ? deliveryData.region !== 'world' : deliveryData.region !== 'ua')) {
            showToast(msgNeedDelivery);
            renderDeliveryForm();
            return;
        }

        btn.innerText = msgWait;
        btn.disabled = true;

        const orderLang = isWorldwideOrder ? 'eng' : lang;
        const currency = isWorldwideOrder ? '€' : (lang === 'ua' ? '₴' : '€');
        const subtotal = cart.reduce((sum, i) => sum + (isWorldwideOrder ? i.usd : (lang === 'ua' ? i.uah : i.usd)), 0);
        const promoPricing = getPromoPricing(subtotal);
        let total = promoPricing.total;
        let itemsInfo = cart.map((item, idx) => `${idx + 1}. ${item.name} (${item.size}) — ${isWorldwideOrder ? item.usd : (lang === 'ua' ? item.uah : item.usd)}${currency}`).join('\n');
        const orderVisualItems = buildOrderTelegramVisualItems(orderLang);
        let messageText = '';
        const publicOrderCode = generatePublicOrderCode();
        const promoLine = promoPricing.discountAmount > 0
            ? (isWorldwideOrder
                ? `\n🏷 <b>Promo Code:</b> ${promoPricing.code} (-${promoPricing.discountPercent}%)\n💸 <b>Discount:</b> -${formatCurrencyValue(promoPricing.discountAmount)}${currency}`
                : `\n🏷 <b>Промокод:</b> ${promoPricing.code} (-${promoPricing.discountPercent}%)\n💸 <b>Знижка:</b> -${formatCurrencyValue(promoPricing.discountAmount)}${currency}`)
            : '';
        const promoHeaderLine = promoPricing.discountAmount > 0
            ? (isWorldwideOrder
                ? `\n<b>APPLIED PROMO CODE</b>\n`
                : `\n<b>ЗАСТОСОВАНО ПРОМОКОД</b>\n`)
            : '\n';
        const financeSummary = buildOrderFinanceSummary(publicOrderCode);

        if (isWorldwideOrder) {
            const fio = String(deliveryData?.data?.fio || '').trim();
            const phone = String(deliveryData?.data?.phone || '').trim();
            const worldTg = String(deliveryData?.data?.worldTg || deliveryData?.data?.tg || '').trim();
            const country = String(deliveryData?.data?.country || '').trim();
            const regionName = String(deliveryData?.data?.regionName || '').trim();
            const postalCode = String(deliveryData?.data?.postalCode || '').trim();
            const city = String(deliveryData?.data?.city || '').trim();
            const email = String(deliveryData?.data?.email || '').trim();
            const postOfficeAddress = String(deliveryData?.data?.postOfficeAddress || '').trim();
            const residenceAddress = String(deliveryData?.data?.residenceAddress || deliveryData?.data?.address || '').trim();
            const normalizedWorldCountry = country.toLowerCase();
            const switzerlandCountries = new Set(['switzerland', 'швейцарія']); const ukCountries = new Set(['united kingdom', 'great britain', 'великобританія', 'велика британія']);
            const specialWorldCountries = new Set(['slovakia', 'slovak republic', 'словаччина', 'germany', 'німеччина', 'poland', 'польща']);
            const shippingBase = switzerlandCountries.has(normalizedWorldCountry) ? 37 : (ukCountries.has(normalizedWorldCountry) ? 30 : (specialWorldCountries.has(normalizedWorldCountry) ? 20 : 30));
            const shippingStep = Math.floor(Math.max(0, cart.length - 1) / 3) * 5;
            const shippingTotal = shippingBase + shippingStep;
            const goodsTotal = total;
            total = goodsTotal + shippingTotal;

            if (!fio || !phone || !worldTg || !country || !regionName || !postalCode || !city || !email || !postOfficeAddress || !residenceAddress) {
                btn.innerText = payLabel;
                btn.disabled = false;
                return showToast(lang === 'ua' ? 'ЗАПОВНІТЬ УСІ ПОЛЯ WORLDWIDE ДОСТАВКИ!' : 'FILL IN WORLDWIDE DELIVERY DETAILS!');
            }

            messageText = `<b>🌎 NEW WORLDWIDE ORDER 🌎</b>${promoHeaderLine}\n🆔 <b>Order:</b> ${publicOrderCode}\n👤 <b>Full Name:</b> ${fio}\n📞 <b>Phone:</b> ${phone}\n💬 <b>Telegram:</b> ${worldTg}\n📧 <b>Email:</b> ${email}\n🌍 <b>Country:</b> ${country}\n🗺 <b>State / Region:</b> ${regionName}\n📮 <b>Postal Code:</b> ${postalCode}\n🏙 <b>City:</b> ${city}\n📦 <b>Post Office:</b> ${postOfficeAddress}\n🏠 <b>Residence Address:</b> ${residenceAddress}\n\n🛒 <b>Items:</b>\n${itemsInfo}${promoLine}\n\n💳 <b>Payment:</b> Worldwide payment details\n🧾 <b>Goods Total:</b> ${formatCurrencyValue(goodsTotal)}€\n🚚 <b>Shipping:</b> ${formatCurrencyValue(shippingTotal)}€\n📌 <b>Status:</b> created\n<b>💰 TOTAL: ${formatCurrencyValue(total)}€</b>`;
        } else if (paymentRegion === 'ua') {
            const fio = deliveryData.data.fio;
            const phone = deliveryData.data.phone;
            const np = deliveryData.data.np;
            const tg = deliveryData.data.tg;

            if (!fio || !phone || phone.length < 10 || !np) {
                btn.innerText = payLabel;
                btn.disabled = false;
                return showToast(msgErrUa);
            }

            let tgText = tg ? `\n💬 <b>TG / Коментар:</b> ${tg}` : "";
            messageText = `<b>💀 НОВЕ ЗАМОВЛЕННЯ 💀</b>${promoHeaderLine}\n🆔 <b>Номер:</b> ${publicOrderCode}\n👤 <b>ПІБ:</b> ${fio}\n📞 <b>Тел:</b> ${phone}${tgText}\n📦 <b>НП:</b> ${np}\n\n🛒 <b>Товари:</b>\n${itemsInfo}${promoLine}\n\n💳 <b>Оплата:</b> Оплата по реквізитам\n📌 <b>Статус:</b> created\n<b>💰 СУМА: ${formatCurrencyValue(total)}${currency}</b>`;
        }

        try {
            await saveOrderForAccountHistory(orderLang, total);
        } catch (e) {
            // Non-blocking: Do not prevent order submission if account history fails
        }

        let telegramSent = false;
        try {
            const response = await fetch('/api/send', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({
                    message: messageText,
                    image: paymentScreenshot,
                    orderItems: orderVisualItems,
                    financeMessage: financeSummary
                })
            });
            telegramSent = response.ok;
        } catch (e) {
            telegramSent = false;
        }

        try {
            showToast(msgSuccess);
            if (!telegramSent) {
                showToast(msgTelegramWarn);
            }
            cart = [];
            saveCartToStorage();
            updateCartCount();
            clearPaymentScreenshot();
            clearAppliedPromo();
            deliveryData = null;
            deliveryRegion = 'ua';
            paymentRegion = 'ua';
            clearOrderDraft();
            renderOrderSuccess();
        } catch (e) {
            showToast(msgFail);
            btn.innerText = payLabel;
            btn.disabled = false;
        }
    }

    function buildOrderItemsPayload(lang) {
        const grouped = new Map();

        cart.forEach((item) => {
            const unitPrice = lang === 'ua' ? item.uah : item.usd;
            const key = `${item.name}::${item.size}::${unitPrice}`;
            const existing = grouped.get(key);

            if (existing) {
                existing.quantity += 1;
                return;
            }

            grouped.set(key, {
                title: item.name,
                size: item.size,
                price: unitPrice,
                quantity: 1,
                product_id: null,
                image: String(item.image || '').trim(),
                productSlug: String(item.productSlug || '').trim(),
                color: String(item.color || '').trim()
            });
        });

        return Array.from(grouped.values());
    }

    function buildOrderTelegramVisualItems(lang) {
        const products = Array.isArray(window.PRODUCTS_DATA) ? window.PRODUCTS_DATA : [];
        const currency = lang === 'ua' ? '₴' : '€';
        const grouped = buildOrderItemsPayload(lang);
        const normalize = (value) => String(value || '').trim().toLowerCase();

        return grouped.map((item, idx) => {
            const itemTitleNorm = normalize(item.title);
            const product = products.find((p) => {
                const slugNorm = normalize(item.productSlug);
                if (slugNorm && normalize(p?.slug) === slugNorm) {
                    return true;
                }
                const cartNameNorm = normalize(p?.cartName);
                const titleNorm = normalize(p?.title);
                return cartNameNorm === itemTitleNorm || titleNorm === itemTitleNorm;
            });
            const imagePath = String(item.image || '').trim() || product?.image || (product?.gallery && product.gallery[0]) || '';

            const line = `${idx + 1}. ${item.title} (${item.size}) x${item.quantity} - ${item.price}${currency}`;
            return {
                line,
                image: imagePath
            };
        }).filter((entry) => Boolean(entry.image));
    }

    async function saveOrderForAccountHistory(lang, totalPrice) {
        try {
            const user = currentAccountUser || JSON.parse(localStorage.getItem('hd_user_auth') || 'null');
            const payload = {
                user_email: user?.email || undefined,
                user_id: user?.id || undefined,
                total_price: totalPrice,
                items: buildOrderItemsPayload(lang)
            };

            await fetch('/api/orders/create', {
                method: 'POST',
                credentials: 'include',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify(payload)
            });
            return true;
        } catch (e) {
            return false;
        }
    }

    function openPrivacy() {
    const modal = document.getElementById('privacyModal');
    if (modal) modal.style.display = 'flex';
}

function closePrivacy() {
    const modal = document.getElementById('privacyModal');
    if (modal) modal.style.display = 'none';
}

function openPolicy(type) {
    const modal = document.getElementById('policyModal');
    const titleEl = document.getElementById('policyModalTitle');
    const bodyEl = document.getElementById('policyModalBody');
    if (!modal || !titleEl || !bodyEl) return;

    const lang = localStorage.getItem('preferred_lang') || 'ua';
    const content = {
        ua: {
            delivery: {
                title: 'Доставка і оплата',
                paragraphs: [
                    '• Відправка замовлень: 5 робочих днів після підтвердження.',
                    '• Оплата: повна передплата.',
                    '• Доставка виконується по Україні та за кордон через доступні логістичні служби.'
                ]
            },
            agreement: {
                title: 'Угода користувача',
                paragraphs: [
                    '• Оформлюючи замовлення, ви підтверджуєте коректність введених даних.',
                    '• Покупець погоджується з умовами оплати, доставки та повернення.',
                    '• Магазин має право уточнювати деталі замовлення перед відправкою.'
                ]
            },
            returns: {
                title: 'Умови повернення',
                paragraphs: [
                    '• Повернення можливе тільки у разі помилки з боку магазину (не той товар, виробничий дефект або неправильна комплектація).',
                    '• Якщо не підійшов розмір або товар просто не сподобався, повернення не здійснюється.',
                    '• Для розвʼязання спірних ситуацій звертайтесь в підтримку магазину.'
                ]
            }
        },
        eng: {
            delivery: {
                title: 'Delivery & Payment',
                paragraphs: [
                    '• Shipping time: 5 business days after order confirmation.',
                    '• Payment method: full prepayment.',
                    '• Delivery is available in Ukraine and worldwide via available logistics services.'
                ]
            },
            agreement: {
                title: 'User Agreement',
                paragraphs: [
                    '• By placing an order, you confirm that the entered data is correct.',
                    '• The customer agrees to payment, delivery, and return terms.',
                    '• The store may clarify order details before shipment.'
                ]
            },
            returns: {
                title: 'Return Policy',
                paragraphs: [
                    '• Returns are possible only if the store made a mistake (wrong item, production defect, or incorrect order composition).',
                    '• If the size does not fit or you simply changed your mind, returns are not available.',
                    '• Contact support for dispute resolution.'
                ]
            }
        }
    };

    const langPack = content[lang] || content.ua;
    const policy = langPack[type] || langPack.delivery;

    titleEl.textContent = policy.title;
    bodyEl.innerHTML = policy.paragraphs.map((p) => `<p>${p}</p>`).join('');
    modal.style.display = 'flex';
}

function closePolicy() {
    const modal = document.getElementById('policyModal');
    if (modal) modal.style.display = 'none';
}

function setFilterButtonState(category) {
    const buttons = document.querySelectorAll('.filter-btn');

    buttons.forEach(btn => {
        const btnOnClick = String(btn.getAttribute('onclick') || '');
        if (btnOnClick.includes(`'${category}'`)) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
}

function updateSearchPlaceholder() {
    const input = document.getElementById('catalogSearchInput');
    if (!input) return;

    const lang = localStorage.getItem('preferred_lang') || 'ua';
    input.placeholder = lang === 'ua'
        ? 'Пошук товару за назвою...'
        : 'Search products by name...';
}

function setCardVisibility(card, isVisible) {
    if (isVisible) {
        const wasHidden = card.style.display === 'none' || !card.style.display;
        card.style.display = 'flex';
        if (wasHidden) {
            card.classList.remove('card-fade-in');
            // Microtask to trigger smooth animation
            requestAnimationFrame(() => {
                card.classList.add('card-fade-in');
            });
        }
    } else {
        card.classList.remove('card-fade-in');
        card.style.display = 'none';
    }
}

function setCatalogEmptyState(isEmpty) {
    const emptyState = document.getElementById('catalogEmptyState');
    if (!emptyState) return;
    emptyState.hidden = !isEmpty;
}

function renderCatalogPagination(totalPages, totalItems) {
    const paginationEl = document.getElementById('catalogPagination');
    if (!paginationEl) return;

    if (totalPages <= 1 || totalItems === 0) {
        paginationEl.innerHTML = '';
        paginationEl.hidden = true;
        return;
    }

    paginationEl.hidden = false;
    const lang = localStorage.getItem('preferred_lang') || 'ua';
    const prevTitle = lang === 'ua' ? 'Попередня сторінка' : 'Previous page';
    const nextTitle = lang === 'ua' ? 'Наступна сторінка' : 'Next page';
    const pageLabel = lang === 'ua' ? 'Сторінка' : 'Page';

    let html = '';

    // Prev Button
    const prevDisabled = currentCatalogPage <= 1;
    html += `<button type="button" class="catalog-page-btn nav-btn prev-btn" aria-label="${prevTitle}" title="${prevTitle}" onclick="goToCatalogPage(${currentCatalogPage - 1})" ${prevDisabled ? 'disabled aria-disabled="true"' : ''}>&#10094;</button>`;

    // Page Numbers
    if (totalPages <= 7) {
        for (let i = 1; i <= totalPages; i++) {
            const isActive = i === currentCatalogPage;
            html += `<button type="button" class="catalog-page-btn ${isActive ? 'active' : ''}" aria-label="${pageLabel} ${i}" ${isActive ? 'aria-current="page"' : `onclick="goToCatalogPage(${i})"`}>${i}</button>`;
        }
    } else {
        const pages = [];
        pages.push(1);

        if (currentCatalogPage > 3) {
            pages.push('...');
        }

        const start = Math.max(2, currentCatalogPage - 1);
        const end = Math.min(totalPages - 1, currentCatalogPage + 1);

        for (let i = start; i <= end; i++) {
            if (!pages.includes(i)) {
                pages.push(i);
            }
        }

        if (currentCatalogPage < totalPages - 2) {
            if (!pages.includes('...')) {
                pages.push('...');
            }
        }

        if (!pages.includes(totalPages)) {
            pages.push(totalPages);
        }

        pages.forEach((p) => {
            if (p === '...') {
                html += `<span class="catalog-page-ellipsis" aria-hidden="true">&hellip;</span>`;
            } else {
                const isActive = p === currentCatalogPage;
                html += `<button type="button" class="catalog-page-btn ${isActive ? 'active' : ''}" aria-label="${pageLabel} ${p}" ${isActive ? 'aria-current="page"' : `onclick="goToCatalogPage(${p})"`}>${p}</button>`;
            }
        });
    }

    // Next Button
    const nextDisabled = currentCatalogPage >= totalPages;
    html += `<button type="button" class="catalog-page-btn nav-btn next-btn" aria-label="${nextTitle}" title="${nextTitle}" onclick="goToCatalogPage(${currentCatalogPage + 1})" ${nextDisabled ? 'disabled aria-disabled="true"' : ''}>&#10095;</button>`;

    paginationEl.innerHTML = html;
}

function goToCatalogPage(pageNumber, shouldScroll = true) {
    if (pageNumber < 1 || pageNumber === currentCatalogPage) return;
    currentCatalogPage = pageNumber;
    applyCatalogFilters(true);

    if (shouldScroll) {
        const catalogAnchor = document.getElementById('catalog') || document.querySelector('.shop-grid');
        if (catalogAnchor) {
            const yOffset = -90;
            const y = catalogAnchor.getBoundingClientRect().top + window.pageYOffset + yOffset;
            window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
        }
    }
}

function applyCatalogFilters(preservePage = false) {
    if (!preservePage) {
        currentCatalogPage = 1;
    }

    const cards = Array.from(document.querySelectorAll('.shop-grid .product-card'));
    const search = String(catalogSearchQuery || '').trim().toLowerCase();
    const matchingCards = [];

    cards.forEach(card => {
        const cardCategory = String(card.getAttribute('data-category') || '');
        const titleEl = card.querySelector('.product-title');
        const titleText = String(titleEl ? titleEl.textContent : '').trim().toLowerCase();

        const categoryMatch = activeCatalogCategory === 'all' || cardCategory === activeCatalogCategory;
        const searchMatch = !search || titleText.includes(search);
        if (categoryMatch && searchMatch) {
            matchingCards.push(card);
        }
    });

    const totalPages = Math.max(1, Math.ceil(matchingCards.length / CATALOG_ITEMS_PER_PAGE));
    currentCatalogPage = Math.min(Math.max(1, currentCatalogPage), totalPages);

    const startIndex = (currentCatalogPage - 1) * CATALOG_ITEMS_PER_PAGE;
    const endIndex = startIndex + CATALOG_ITEMS_PER_PAGE;
    const visibleCardsSet = new Set(matchingCards.slice(startIndex, endIndex));

    cards.forEach(card => {
        const isVisible = visibleCardsSet.has(card);
        setCardVisibility(card, isVisible);
    });

    const shouldShowEmpty = matchingCards.length === 0 && (search.length > 0 || activeCatalogCategory !== 'all' || cards.length === 0);
    setCatalogEmptyState(shouldShowEmpty);

    renderCatalogPagination(totalPages, matchingCards.length);
}

function filterProducts(category) {
    activeCatalogCategory = category;
    setFilterButtonState(category);
    currentCatalogPage = 1;
    applyCatalogFilters(false);
}

function initCatalogSearch() {
    const input = document.getElementById('catalogSearchInput');
    if (!input) return;

    input.addEventListener('input', (event) => {
        catalogSearchQuery = String(event.target.value || '');
        currentCatalogPage = 1;
        applyCatalogFilters(false);
    });

    updateSearchPlaceholder();
}

window.applyCatalogFilters = applyCatalogFilters;
window.goToCatalogPage = goToCatalogPage;
window.filterProducts = filterProducts;

// Функция переключения языка
function setLang(lang) {
    localStorage.setItem('preferred_lang', lang);
    document.body.classList.toggle('lang-ua', lang === 'ua');
    document.body.classList.toggle('lang-eng', lang === 'eng');
    syncCatalogDescriptionsFromData();
    
    document.querySelectorAll('[data-ua]').forEach(el => {
        const translation = el.getAttribute('data-' + lang);
        if (translation) {
            el.innerText = translation;
        }
    });

    // Цей рядок змусить кошик перемалюватися з новою мовою "Total/Всього"
    renderCart();

    const uaBtn = document.getElementById('lang-ua');
    const engBtn = document.getElementById('lang-eng');
    if (uaBtn && engBtn) {
        uaBtn.classList.toggle('active', lang === 'ua');
        engBtn.classList.toggle('active', lang === 'eng');
    }

    updatePrices(lang);
    updateContact();
    updateSearchPlaceholder();
    applyCatalogFilters(true);
    document.dispatchEvent(new CustomEvent('languageChanged', { detail: { lang } }));
}

function updatePrices(lang) {
  document.querySelectorAll('.price').forEach(el => {
    el.innerText = lang === 'ua' ? el.getAttribute('data-uah') : el.getAttribute('data-usd');
  });
  refreshCatalogPricePreview();
}

// Запускаем проверку языка сразу при загрузке страницы
document.addEventListener('DOMContentLoaded', () => {
    initCatalogSearch();
    setFilterButtonState(activeCatalogCategory);
    const savedLang = localStorage.getItem('preferred_lang') || 'ua';
    setLang(savedLang);
    applyCatalogFilters();
});

document.addEventListener('DOMContentLoaded', () => {
    const grid = document.querySelector('.shop-grid');
    if (!grid) return;

    grid.addEventListener('change', (event) => {
        if (event.target && event.target.tagName === 'SELECT') {
            refreshCatalogPricePreview();
        }
    });

    refreshCatalogPricePreview();
});

// Логіка для перевертання стрілочки в select
document.addEventListener('click', (event) => {
    if (event.target && event.target.tagName === 'SELECT') {
        event.target.classList.toggle('is-open');
    } else {
        document.querySelectorAll('select.is-open').forEach(sel => sel.classList.remove('is-open'));
    }
});
document.addEventListener('change', (event) => {
    if (event.target && event.target.tagName === 'SELECT') {
        event.target.classList.remove('is-open');
    }
});
document.addEventListener('focusout', (event) => {
    if (event.target && event.target.tagName === 'SELECT') {
        event.target.classList.remove('is-open');
    }
});

function updateContact() {
    const lang = localStorage.getItem('preferred_lang') || 'ua';

    const link = document.getElementById("contact-link");
    const title = document.getElementById("contact-title");
    if (!link || !title) return;

    const t = {
        title: lang === 'ua' ? "Контакт оператора (Telegram)" : "Operator Contact (Telegram)",
        tg: "@Hardcore_Division_bot"
    };

    title.textContent = t.title;
    const handleEl = link.querySelector('.operator-handle');

    if (handleEl) {
        handleEl.textContent = t.tg;
    } else {
        link.textContent = t.tg;
    }

    link.href = "https://t.me/Hardcore_Division_bot";
    link.target = "_blank";
}

/* ==========================================================================
   ACCOUNT MODAL, AUTH & MULTILINGUAL SUPPORT (UA / ENG)
   ========================================================================== */
const ACCOUNT_I18N = {
    ua: {
        tabLogin: 'ВХІД',
        tabRegister: 'РЕЄСТРАЦІЯ',
        emailPlaceholder: 'Електронна пошта (Email)',
        passwordPlaceholder: 'Пароль',
        passwordRegPlaceholder: 'Пароль (від 6 символів)',
        passwordConfirmPlaceholder: 'Повторіть пароль',
        btnLogin: 'УВІЙТИ',
        btnLoginLoading: 'Вхід...',
        btnRegister: 'ЗАРЕЄСТРУВАТИСЯ',
        btnRegisterLoading: 'Реєстрація...',
        btnLogout: 'ВИЙТИ',
        defaultUser: 'Користувач',
        ordersTitle: 'МОЇ ЗАМОВЛЕННЯ',
        ordersLoading: 'Завантаження замовлень...',
        ordersEmpty: 'У вас ще немає замовлень.',
        ordersError: 'Не вдалося завантажити історію замовлень.',
        orderPrefix: '№ ',
        ttnPrefix: 'ТТН: ',
        totalPrefix: 'Сума: ',
        statusPacking: 'Пакування',
        statusShipping: 'Відправлено',
        statusCompleted: 'Завершено',
        modalLoading: 'Завантаження...',
        errEnterEmailPass: 'Введіть пошту та пароль',
        errFillAllFields: 'Заповніть усі поля',
        errPassMinLen: 'Пароль має містити щонайменше 6 символів',
        errPassMismatch: 'Паролі не співпадають',
        errLoginFailed: 'Помилка входу',
        errRegFailed: 'Помилка реєстрації'
    },
    eng: {
        tabLogin: 'LOG IN',
        tabRegister: 'REGISTER',
        emailPlaceholder: 'Email address',
        passwordPlaceholder: 'Password',
        passwordRegPlaceholder: 'Password (min. 6 chars)',
        passwordConfirmPlaceholder: 'Confirm password',
        btnLogin: 'LOG IN',
        btnLoginLoading: 'Logging in...',
        btnRegister: 'REGISTER',
        btnRegisterLoading: 'Registering...',
        btnLogout: 'LOG OUT',
        defaultUser: 'User',
        ordersTitle: 'MY ORDERS',
        ordersLoading: 'Loading orders...',
        ordersEmpty: 'You have no orders yet.',
        ordersError: 'Failed to load order history.',
        orderPrefix: 'Order #',
        ttnPrefix: 'Tracking: ',
        totalPrefix: 'Total: ',
        statusPacking: 'Packing',
        statusShipping: 'Shipped',
        statusCompleted: 'Completed',
        modalLoading: 'Loading...',
        errEnterEmailPass: 'Please enter email and password',
        errFillAllFields: 'Please fill in all fields',
        errPassMinLen: 'Password must be at least 6 characters',
        errPassMismatch: 'Passwords do not match',
        errLoginFailed: 'Login failed',
        errRegFailed: 'Registration failed'
    }
};

function getAccountLang() {
    return localStorage.getItem('preferred_lang') === 'eng' ? 'eng' : 'ua';
}

function getAccountI18n(key) {
    const lang = getAccountLang();
    const dict = ACCOUNT_I18N[lang] || ACCOUNT_I18N.ua;
    return dict[key] !== undefined ? dict[key] : (ACCOUNT_I18N.ua[key] || '');
}

function escapeAccountHtml(str) {
    if (str == null) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function formatAccountOrderStatus(rawStatus, lang) {
    const status = String(rawStatus || 'Пакування').trim();
    const isEng = lang === 'eng';
    let badgeClass = 'account-badge--packing';
    let label = isEng ? 'Packing' : 'Пакування';

    if (status.includes('Відправ') || status.toLowerCase().includes('ship')) {
        badgeClass = 'account-badge--shipping';
        label = isEng ? 'Shipped' : 'Відправлено';
    } else if (status.includes('Заверш') || status.toLowerCase().includes('complet') || status.toLowerCase().includes('done')) {
        badgeClass = 'account-badge--done';
        label = isEng ? 'Completed' : 'Завершено';
    } else if (isEng && status === 'Пакування') {
        label = 'Packing';
    } else if (!isEng && status.toLowerCase() === 'packing') {
        label = 'Пакування';
    } else {
        label = status;
    }

    return { badgeClass, label };
}

let currentAccountUser = null;
let currentAccountTab = 'login';

function ensureAccountModal() {
    let modal = document.getElementById('accountModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'accountModal';
        modal.className = 'modal account-modal';
        modal.innerHTML = `
            <div class="account-modal-backdrop" onclick="closeAccountModal()"></div>
            <div class="account-modal-card">
                <button class="account-modal-close" onclick="closeAccountModal()" aria-label="Close">&times;</button>
                <div id="accountModalBody"></div>
            </div>
        `;
        document.body.appendChild(modal);
    }
    return modal;
}

function openAccountModal(e) {
    if (e && e.preventDefault) e.preventDefault();
    const modal = ensureAccountModal();
    modal.style.display = 'flex';
    checkAccountSessionAndRender();
}

function closeAccountModal() {
    const modal = document.getElementById('accountModal');
    if (modal) modal.style.display = 'none';
}

async function checkAccountSessionAndRender() {
    const bodyEl = document.getElementById('accountModalBody');
    if (!bodyEl) return;

    // 1. Instant check from localStorage
    const savedUserRaw = localStorage.getItem('hd_user_auth');
    if (savedUserRaw) {
        try {
            const savedUser = JSON.parse(savedUserRaw);
            if (savedUser && (savedUser.email || savedUser.id)) {
                currentAccountUser = savedUser;
                syncAccountButtonState(true);
                renderAccountProfileView(savedUser);
                return;
            }
        } catch (e) {
            // continue to server check
        }
    }

    bodyEl.innerHTML = `<div style="text-align:center; padding: 30px; color:#888;">${getAccountI18n('modalLoading')}</div>`;

    try {
        const response = await fetch('/api/auth/me', {
            method: 'GET',
            credentials: 'include',
            cache: 'no-store'
        });

        if (response.ok) {
            const data = await response.json();
            if (data && data.authenticated && data.role === 'user' && data.user) {
                currentAccountUser = data.user;
                localStorage.setItem('hd_user_auth', JSON.stringify(data.user));
                syncAccountButtonState(true);
                renderAccountProfileView(data.user);
                return;
            }
        }
    } catch (e) {
        // Fallback to guest
    }

    currentAccountUser = null;
    localStorage.removeItem('hd_user_auth');
    syncAccountButtonState(false);
    renderAccountAuthView(currentAccountTab);
}

function renderAccountAuthView(tab = 'login') {
    currentAccountTab = tab;
    const bodyEl = document.getElementById('accountModalBody');
    if (!bodyEl) return;

    const isLogin = tab === 'login';
    bodyEl.innerHTML = `
        <div class="account-tabs">
            <button class="account-tab-btn ${isLogin ? 'active' : ''}" onclick="switchAccountTab('login')">${getAccountI18n('tabLogin')}</button>
            <button class="account-tab-btn ${!isLogin ? 'active' : ''}" onclick="switchAccountTab('register')">${getAccountI18n('tabRegister')}</button>
        </div>

        ${isLogin ? `
            <form class="account-form" onsubmit="event.preventDefault(); handleAccountLogin();">
                <input type="email" id="accLoginEmail" class="account-input" placeholder="${getAccountI18n('emailPlaceholder')}" autocomplete="email" required>
                <input type="password" id="accLoginPass" class="account-input" placeholder="${getAccountI18n('passwordPlaceholder')}" autocomplete="current-password" required>
                <div id="accAuthError" class="account-error-msg"></div>
                <button type="submit" id="accSubmitBtn" class="account-submit-btn">${getAccountI18n('btnLogin')}</button>
            </form>
        ` : `
            <form class="account-form" onsubmit="event.preventDefault(); handleAccountRegister();">
                <input type="email" id="accRegEmail" class="account-input" placeholder="${getAccountI18n('emailPlaceholder')}" autocomplete="email" required>
                <input type="password" id="accRegPass" class="account-input" placeholder="${getAccountI18n('passwordRegPlaceholder')}" autocomplete="new-password" required>
                <input type="password" id="accRegPassConfirm" class="account-input" placeholder="${getAccountI18n('passwordConfirmPlaceholder')}" autocomplete="new-password" required>
                <div id="accAuthError" class="account-error-msg"></div>
                <button type="submit" id="accSubmitBtn" class="account-submit-btn">${getAccountI18n('btnRegister')}</button>
            </form>
        `}
    `;
}

function switchAccountTab(tab) {
    renderAccountAuthView(tab);
}

async function handleAccountLogin() {
    const email = (document.getElementById('accLoginEmail')?.value || '').trim();
    const password = document.getElementById('accLoginPass')?.value || '';
    const errorEl = document.getElementById('accAuthError');
    const submitBtn = document.getElementById('accSubmitBtn');

    if (!email || !password) {
        if (errorEl) errorEl.textContent = getAccountI18n('errEnterEmailPass');
        return;
    }

    if (errorEl) errorEl.textContent = '';
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = getAccountI18n('btnLoginLoading');
    }

    try {
        const res = await fetch('/api/auth?action=login', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });

        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.error || getAccountI18n('errLoginFailed'));
        }

        currentAccountUser = data.user;
        localStorage.setItem('hd_user_auth', JSON.stringify(data.user));
        syncAccountButtonState(true);
        renderAccountProfileView(data.user);
    } catch (err) {
        if (errorEl) errorEl.textContent = err.message;
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = getAccountI18n('btnLogin');
        }
    }
}

async function handleAccountRegister() {
    const email = (document.getElementById('accRegEmail')?.value || '').trim();
    const password = document.getElementById('accRegPass')?.value || '';
    const passwordConfirm = document.getElementById('accRegPassConfirm')?.value || '';
    const errorEl = document.getElementById('accAuthError');
    const submitBtn = document.getElementById('accSubmitBtn');

    if (!email || !password || !passwordConfirm) {
        if (errorEl) errorEl.textContent = getAccountI18n('errFillAllFields');
        return;
    }

    if (password.length < 6) {
        if (errorEl) errorEl.textContent = getAccountI18n('errPassMinLen');
        return;
    }

    if (password !== passwordConfirm) {
        if (errorEl) errorEl.textContent = getAccountI18n('errPassMismatch');
        return;
    }

    if (errorEl) errorEl.textContent = '';
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = getAccountI18n('btnRegisterLoading');
    }

    try {
        const res = await fetch('/api/auth?action=register', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });

        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.error || getAccountI18n('errRegFailed'));
        }

        currentAccountUser = data.user;
        localStorage.setItem('hd_user_auth', JSON.stringify(data.user));
        syncAccountButtonState(true);
        renderAccountProfileView(data.user);
    } catch (err) {
        if (errorEl) errorEl.textContent = err.message;
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = getAccountI18n('btnRegister');
        }
    }
}

async function handleAccountLogout() {
    try {
        await fetch('/api/auth?action=logout', {
            method: 'POST',
            credentials: 'include'
        });
    } catch (e) {
        // Continue
    }

    currentAccountUser = null;
    localStorage.removeItem('hd_user_auth');
    syncAccountButtonState(false);
    renderAccountAuthView('login');
}

async function renderAccountProfileView(user) {
    const bodyEl = document.getElementById('accountModalBody');
    if (!bodyEl) return;

    const userEmail = (user && user.email) ? user.email : getAccountI18n('defaultUser');
    const safeEmail = escapeAccountHtml(userEmail);

    bodyEl.innerHTML = `
        <div class="account-profile-box">
            <div class="account-profile-header">
                <div class="account-user-badge">
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                        <circle cx="12" cy="7" r="4"/>
                    </svg>
                    <span title="${safeEmail}">${safeEmail}</span>
                </div>
                <button class="account-logout-btn" onclick="handleAccountLogout()">${getAccountI18n('btnLogout')}</button>
            </div>

            <div class="account-orders-section">
                <h3 class="account-orders-heading">${getAccountI18n('ordersTitle')}</h3>
                <div id="accOrdersScroll" class="account-orders-scroll" style="margin-top: 12px;">
                    <div style="text-align: center; padding: 20px; color: #777;">${getAccountI18n('ordersLoading')}</div>
                </div>
            </div>
        </div>
    `;

    loadUserOrdersIntoModal();
}

async function loadUserOrdersIntoModal() {
    const listEl = document.getElementById('accOrdersScroll');
    if (!listEl) return;

    const lang = getAccountLang();
    const user = currentAccountUser || JSON.parse(localStorage.getItem('hd_user_auth') || 'null');
    const userEmail = (user && user.email) ? user.email.trim().toLowerCase() : '';
    const emailParam = userEmail ? `?email=${encodeURIComponent(userEmail)}` : '';

    try {
        const res = await fetch(`/api/orders${emailParam}`, {
            method: 'GET',
            credentials: 'include',
            cache: 'no-store'
        });

        if (!res.ok) throw new Error('Failed to load orders');
        const data = await res.json();
        const orders = Array.isArray(data.orders) ? data.orders : [];

        if (!orders.length) {
            listEl.innerHTML = `<div class="account-empty-state">${getAccountI18n('ordersEmpty')}</div>`;
            return;
        }

        const dateLocale = lang === 'eng' ? 'en-GB' : 'uk-UA';
        const currencySymbol = lang === 'eng' ? '€' : '₴';
        const orderPrefix = getAccountI18n('orderPrefix');
        const ttnPrefix = getAccountI18n('ttnPrefix');
        const totalPrefix = getAccountI18n('totalPrefix');

        listEl.innerHTML = orders.map((order) => {
            const { badgeClass, label: statusLabel } = formatAccountOrderStatus(order.status, lang);

            const items = Array.isArray(order.order_items) ? order.order_items : (Array.isArray(order.items) ? order.items : []);
            const itemsHtml = items.map((item) => {
                const sizeText = item.size ? ` (${escapeAccountHtml(item.size)})` : '';
                const itemTitle = escapeAccountHtml(item.title || item.name || '');
                const itemPrice = item.price != null ? item.price : 0;
                return `<li>${item.quantity || 1} × ${itemTitle}${sizeText} — ${itemPrice}${currencySymbol}</li>`;
            }).join('');

            const dateStr = order.created_at ? new Date(order.created_at).toLocaleDateString(dateLocale) : '';
            const safeOrderId = escapeAccountHtml(order.id);
            const safeTracking = order.tracking_number ? escapeAccountHtml(order.tracking_number) : '';

            return `
                <div class="account-order-card">
                    <div class="account-order-head">
                        <strong>${orderPrefix}${safeOrderId}</strong>
                        <span>${dateStr}</span>
                    </div>
                    <div class="account-order-status-line">
                        <span class="account-badge ${badgeClass}">${statusLabel}</span>
                        ${safeTracking ? `<span class="account-order-ttn" style="margin-left: 8px;">${ttnPrefix}${safeTracking}</span>` : ''}
                    </div>
                    ${itemsHtml ? `<ul class="account-order-items-list">${itemsHtml}</ul>` : ''}
                    <div class="account-order-bottom">
                        <span></span>
                        <span class="account-order-sum">${totalPrefix}${order.total_price}${currencySymbol}</span>
                    </div>
                </div>
            `;
        }).join('');
    } catch (e) {
        listEl.innerHTML = `<div class="account-empty-state">${getAccountI18n('ordersError')}</div>`;
    }
}

async function syncAccountButtonState(forcedState) {
    const accountButtons = document.querySelectorAll('.account-icon-btn, [data-account-link="true"]');
    if (!accountButtons.length) return;

    let isUserAuthenticated = Boolean(forcedState);
    if (forcedState === undefined) {
        const savedUserRaw = localStorage.getItem('hd_user_auth');
        if (savedUserRaw) {
            try {
                const savedUser = JSON.parse(savedUserRaw);
                if (savedUser && (savedUser.email || savedUser.id)) {
                    isUserAuthenticated = true;
                    currentAccountUser = savedUser;
                }
            } catch (e) {
                // continue
            }
        }

        if (!isUserAuthenticated) {
            try {
                const response = await fetch('/api/auth/me', {
                    method: 'GET',
                    credentials: 'include',
                    cache: 'no-store'
                });

                if (response.ok) {
                    const payload = await response.json();
                    isUserAuthenticated = Boolean(payload && payload.authenticated && payload.role === 'user');
                    if (isUserAuthenticated && payload.user) {
                        currentAccountUser = payload.user;
                        localStorage.setItem('hd_user_auth', JSON.stringify(payload.user));
                    }
                }
            } catch (e) {
                isUserAuthenticated = false;
            }
        }
    }

    accountButtons.forEach((button) => {
        button.classList.toggle('account-btn-auth', isUserAuthenticated);
        // Intercept click to open modal
        if (!button.dataset.modalBound) {
            button.dataset.modalBound = 'true';
            button.addEventListener('click', (e) => {
                e.preventDefault();
                openAccountModal(e);
            });
        }
    });
}

document.addEventListener('languageChanged', () => {
    // Re-render account modal if currently open
    const modal = document.getElementById('accountModal');
    if (modal && modal.style.display === 'flex') {
        if (currentAccountUser) {
            renderAccountProfileView(currentAccountUser);
        } else {
            renderAccountAuthView(currentAccountTab);
        }
    }
});

function initWinterTheme() {
    if (!document.body || document.body.classList.contains('admin-page-body')) return;
    document.body.classList.add('winter-theme');

    const header = document.getElementById('mainHeader');
    const renderGarland = () => {
        if (!header) return;
        let garland = header.querySelector('.winter-garland');
        if (!garland) {
            garland = document.createElement('div');
            garland.className = 'winter-garland';
            garland.setAttribute('aria-hidden', 'true');
            header.appendChild(garland);
        }

        const headerWidth = Math.max(320, header.clientWidth || window.innerWidth);
        const isMobile = window.innerWidth <= 768;
        const spanTarget = isMobile ? 165 : 240;
        const spanCount = Math.max(2, Math.round(headerWidth / spanTarget));
        const spanWidth = headerWidth / spanCount;
        const sagY = isMobile ? 22 : 28;
        const startY = 2;

        const bulbColors = ['is-crimson', 'is-gold', 'is-blue', 'is-green'];
        const tPositions = isMobile ? [0.24, 0.5, 0.76] : [0.2, 0.4, 0.6, 0.8];

        let wirePath = `M 0 ${startY}`;
        let bulbsHtml = '';
        let bulbIndex = 0;

        for (let s = 0; s < spanCount; s += 1) {
            const x0 = s * spanWidth;
            const x2 = (s + 1) * spanWidth;
            const x1 = x0 + spanWidth / 2;
            wirePath += ` Q ${x1.toFixed(1)} ${sagY} ${x2.toFixed(1)} ${startY}`;

            for (let j = 0; j < tPositions.length; j += 1) {
                const t = tPositions[j];
                const omt = 1 - t;
                const bx = omt * omt * x0 + 2 * omt * t * x1 + t * t * x2;
                const by = omt * omt * startY + 2 * omt * t * sagY + t * t * startY;
                const tilt = ((t - 0.5) * -10).toFixed(1);

                const colorClass = bulbColors[bulbIndex % bulbColors.length];
                const glowDelay = ((bulbIndex * 0.42) % 3.8).toFixed(2);
                const swayDelay = ((bulbIndex * 0.65) % 4.5).toFixed(2);
                const leftPct = ((bx / headerWidth) * 100).toFixed(2);

                bulbsHtml += `
                    <span class="winter-lamp ${colorClass}" style="left:${leftPct}%; top:${(by - 1).toFixed(1)}px; --lamp-tilt:${tilt}deg; --glow-delay:${glowDelay}s; --sway-delay:${swayDelay}s;">
                        <span class="winter-lamp-socket"></span>
                        <span class="winter-lamp-bulb"></span>
                    </span>
                `;
                bulbIndex += 1;
            }
        }

        const svgHeight = sagY + 8;
        garland.innerHTML = `
            <svg class="winter-garland-wire" viewBox="0 0 ${headerWidth} ${svgHeight}" preserveAspectRatio="none" aria-hidden="true">
                <path d="${wirePath}" fill="none" stroke="rgba(0, 0, 0, 0.85)" stroke-width="2.6" />
                <path d="${wirePath}" fill="none" stroke="rgba(96, 100, 112, 0.68)" stroke-width="1.25" />
            </svg>
            ${bulbsHtml}
        `;
    };

    renderGarland();
    window.addEventListener('resize', renderGarland);

    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        return;
    }

    if (document.getElementById('winterSnowCanvas')) return;
    const canvas = document.createElement('canvas');
    canvas.id = 'winterSnowCanvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let flakes = [];

    const createFlake = (randomY = false) => {
        const depth = Math.random();
        return {
            x: Math.random() * width,
            y: randomY ? Math.random() * height : -10,
            r: 0.9 + depth * 1.9,
            speedY: 0.35 + depth * 0.85,
            drift: (Math.random() - 0.5) * 0.35,
            phase: Math.random() * Math.PI * 2,
            phaseSpeed: 0.008 + Math.random() * 0.012,
            alpha: 0.18 + depth * 0.45
        };
    };

    const resize = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const targetCount = width <= 768 ? 28 : 48;
        if (flakes.length === 0) {
            flakes = Array.from({ length: targetCount }, () => createFlake(true));
        } else if (flakes.length < targetCount) {
            while (flakes.length < targetCount) flakes.push(createFlake(true));
        } else if (flakes.length > targetCount) {
            flakes.length = targetCount;
        }
    };

    resize();
    window.addEventListener('resize', resize);

    const tick = () => {
        if (!document.hidden) {
            ctx.clearRect(0, 0, width, height);
            for (let i = 0; i < flakes.length; i += 1) {
                const f = flakes[i];
                f.phase += f.phaseSpeed;
                f.y += f.speedY;
                f.x += f.drift + Math.sin(f.phase) * 0.28;

                if (f.y > height + 8) {
                    flakes[i] = createFlake(false);
                    continue;
                }
                if (f.x < -8) f.x = width + 8;
                if (f.x > width + 8) f.x = -8;

                ctx.beginPath();
                ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(224, 238, 255, ${f.alpha.toFixed(2)})`;
                ctx.fill();
            }
        }
        window.requestAnimationFrame(tick);
    };

    window.requestAnimationFrame(tick);
}

document.addEventListener('DOMContentLoaded', () => {
    updateContact();
    syncAccountButtonState();
    initGalleryBackdropClose();
    handleMonoReturnFromUrl();
    initWinterTheme();
});

window.addEventListener('pageshow', () => {
    syncAccountButtonState();
    handleMonoReturnFromUrl();
});
