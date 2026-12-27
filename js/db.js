// Shared State Object
const state = {
    wallets: JSON.parse(localStorage.getItem('keuangan_wallets28')) || [
        { id: 1, name: 'Dompet Tunai', balance: 0, type: 'cash' },
        { id: 2, name: 'Rekening Bank', balance: 0, type: 'cash' },
        { id: 3, name: 'Portofolio Saham', balance: 0, type: 'invest' }
    ],
    transactions: JSON.parse(localStorage.getItem('keuangan_transactions28')) || [],
    customCategories: JSON.parse(localStorage.getItem('transaksiku_custom_categories')) || [],
    savingsGoals: JSON.parse(localStorage.getItem('transaksiku_savings_goals')) || [],
    debts: JSON.parse(localStorage.getItem('transaksiku_debts')) || [],
    receivables: JSON.parse(localStorage.getItem('transaksiku_receivables')) || [],
    budgetSettings: JSON.parse(localStorage.getItem('transaksiku_budget_settings')) || {
        activeMode: 'envelope',
        monthlyTotal: 3600000,
        period: 'monthly',
        categoryBudgets: {
            "Makanan & Minuman": 1200000,
            "Belanja Kebutuhan": 600000,
            "Belanja Keinginan": 400000,
            "Transportasi": 400000,
            "Tagihan & Utilitas": 650000,
            "Hiburan": 350000
        },
        rolloverEnabled: true,
        rolloverBalance: 0,
        lastRolloverMonth: null,
        notificationsEnabled: true
    },
    hideBalancesActive: localStorage.getItem('transaksiku_hide_balances') === 'true',
    myChart: null,
    myComparisonChart: null,
    receivablesChart: null
};

// Kantong Tabungan Impian hanya dipastikan ada jika terdapat target tabungan aktif dengan saldo tersimpan
const totalSavingsInGoals = (state.savingsGoals || []).reduce((sum, g) => sum + (Number(g.currentAmount) || 0), 0);
if (totalSavingsInGoals > 0) {
    const centralWallet = getOrCreateCentralSavingsWallet();
    if (centralWallet.balance === 0) {
        centralWallet.balance = totalSavingsInGoals;
    }
} else if (!state.savingsGoals || state.savingsGoals.length === 0) {
    // Jika tidak ada target tabungan sama sekali dan kantong impian bersaldo 0, bersihkan agar tidak muncul kembali
    state.wallets = (state.wallets || []).filter(w => !((w.id === 999001 || w.name === '🐷 Tabungan Impian') && w.balance === 0));
}

if (state.budgetSettings && state.budgetSettings.activeMode === '50_30_20') {
    state.budgetSettings.activeMode = 'envelope';
}

if (Array.isArray(state.transactions)) {
    state.transactions.forEach(t => {
        if (!t.mainType && t.type) {
            t.mainType = t.type;
        }
        if (!t.desc && t.note) {
            t.desc = t.note;
        }
        if (!t.walletName && t.walletId) {
            const w = state.wallets.find(wal => wal.id == t.walletId);
            if (w) t.walletName = w.name;
        }
        if (!t.date && t.timestamp) {
            const d = new Date(t.timestamp);
            t.date = d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
        }
        // Normalize category names
        if (t.category === 'Makanan') t.category = 'Makanan & Minuman';
        if (t.category === 'Tagihan') t.category = 'Tagihan & Utilitas';
        if (t.category === 'Belanja') t.category = 'Belanja Kebutuhan';
    });
}

if (state.budgetSettings) {
    if (!state.budgetSettings.needsCategories) state.budgetSettings.needsCategories = [];
    if (!state.budgetSettings.needsCategories.includes("Makanan & Minuman")) {
        state.budgetSettings.needsCategories.push("Makanan & Minuman");
    }
    if (!state.budgetSettings.needsCategories.includes("Belanja Kebutuhan")) {
        state.budgetSettings.needsCategories.push("Belanja Kebutuhan");
    }
    if (!state.budgetSettings.needsCategories.includes("Tagihan & Utilitas")) {
        state.budgetSettings.needsCategories.push("Tagihan & Utilitas");
    }
    if (!state.budgetSettings.wantsCategories) state.budgetSettings.wantsCategories = [];
    if (!state.budgetSettings.wantsCategories.includes("Belanja Keinginan")) {
        state.budgetSettings.wantsCategories.push("Belanja Keinginan");
    }
}

// UI Redraw Callback
let onDataChangedCallback = null;

function registerDataChangedCallback(callback) {
    onDataChangedCallback = callback;
}

function notifyDataChanged() {
    if (onDataChangedCallback) {
        onDataChangedCallback();
    }
}

// Menangani sinkronisasi lokal ke cloud
let isLoggingOut = false;
let lastSyncErrorToastAt = 0;

function showSyncErrorToast(message) {
    const now = Date.now();
    if (now - lastSyncErrorToastAt > 10000) {
        lastSyncErrorToastAt = now;
        if (typeof showToast === 'function') {
            showToast(message);
        }
    }
}

function getResetKey(userId) {
    return userId ? `transaksiku_last_reset_${userId}` : 'transaksiku_last_reset';
}

function getDefaultWallets() {
    return [
        { id: 1, name: 'Dompet Tunai', balance: 0, type: 'cash' },
        { id: 2, name: 'Rekening Bank', balance: 0, type: 'cash' },
        { id: 3, name: 'Portofolio Saham', balance: 0, type: 'invest' }
    ];
}

function getDefaultBudgetSettings() {
    return {
        activeMode: 'envelope',
        monthlyTotal: 3600000,
        period: 'monthly',
        categoryBudgets: {
            "Makanan & Minuman": 1200000,
            "Belanja Kebutuhan": 600000,
            "Belanja Keinginan": 400000,
            "Transportasi": 400000,
            "Tagihan & Utilitas": 650000,
            "Hiburan": 350000
        },
        rolloverEnabled: true,
        rolloverBalance: 0,
        lastRolloverMonth: null,
        notificationsEnabled: true,
        needsCategories: ["Makanan & Minuman", "Belanja Kebutuhan", "Tagihan & Utilitas"],
        wantsCategories: ["Belanja Keinginan"]
    };
}

function clearAccountLocalStorage() {
    const keysToRemove = [
        'keuangan_wallets28',
        'keuangan_transactions28',
        'transaksiku_custom_categories',
        'transaksiku_savings_goals',
        'transaksiku_debts',
        'transaksiku_receivables',
        'transaksiku_budget_settings',
        'transaksiku_hide_balances',
        'transaksiku_deleted_tx_ids',
        'transaksiku_deleted_wallet_ids',
        'transaksiku_deleted_categories',
        'transaksiku_deleted_goal_ids',
        'transaksiku_deleted_debt_ids',
        'transaksiku_deleted_receivable_ids',
        'transaksiku_last_reset',
        'transaksiku_last_uid',
        'transaksiku_pending_sync'
    ];
    keysToRemove.forEach(k => localStorage.removeItem(k));
}

function clearDeletedSyncMarkers() {
    localStorage.removeItem('transaksiku_deleted_tx_ids');
    localStorage.removeItem('transaksiku_deleted_wallet_ids');
    localStorage.removeItem('transaksiku_deleted_categories');
    localStorage.removeItem('transaksiku_deleted_goal_ids');
    localStorage.removeItem('transaksiku_deleted_debt_ids');
    localStorage.removeItem('transaksiku_deleted_receivable_ids');
}

function mergeById(localArr, cloudArr, deletedIds) {
    const map = new Map();
    (cloudArr || []).forEach(item => {
        if (item && item.id !== undefined && !deletedIds.has(item.id)) {
            map.set(item.id, item);
        }
    });
    (localArr || []).forEach(item => {
        if (item && item.id !== undefined && !deletedIds.has(item.id)) {
            const existing = map.get(item.id);
            const localTime = item.updatedAt || item.createdAt || 0;
            const cloudTime = existing ? (existing.updatedAt || existing.createdAt || 0) : -1;
            if (!existing || localTime >= cloudTime) {
                map.set(item.id, item);
            }
        }
    });
    return Array.from(map.values());
}

function triggerCloudSync() {
    if (isLoggingOut) return;
    if (localStorage.getItem('transaksiku_user_logged_in') === 'true') {
        syncLocalToCloud().catch(err => console.error('Cloud sync failed:', err));
    }
}

// Menyimpan data lokal ke localStorage
function saveData() {
    const now = Date.now();
    const storedWallets = JSON.parse(localStorage.getItem('keuangan_wallets28') || '[]');
    state.wallets.forEach(w => {
        const stored = storedWallets.find(sw => sw.id === w.id);
        if (!stored || stored.balance !== w.balance || stored.name !== w.name) {
            w.updatedAt = now;
        } else {
            w.updatedAt = stored.updatedAt || w.id;
        }
    });

    localStorage.setItem('keuangan_wallets28', JSON.stringify(state.wallets));
    localStorage.setItem('keuangan_transactions28', JSON.stringify(state.transactions));
    localStorage.setItem('transaksiku_custom_categories', JSON.stringify(state.customCategories));
    localStorage.setItem('transaksiku_savings_goals', JSON.stringify(state.savingsGoals || []));
    localStorage.setItem('transaksiku_debts', JSON.stringify(state.debts || []));
    localStorage.setItem('transaksiku_receivables', JSON.stringify(state.receivables || []));
    localStorage.setItem('transaksiku_budget_settings', JSON.stringify(state.budgetSettings));
    notifyDataChanged();
    triggerCloudSync();
}

// Fungsi penggabung data lokal dan awan secara cerdas (offline-first)
function mergeLocalAndCloud(localData, cloudData) {
    const localWallets = localData.wallets || [];
    const localTransactions = localData.transactions || [];
    const localCategories = localData.customCategories || [];
    const localSavingsGoals = localData.savingsGoals || [];
    const localDebts = localData.debts || [];
    const localReceivables = localData.receivables || [];
    const localBudgetSettings = localData.budgetSettings || null;

    const cloudWallets = cloudData.wallets || [];
    const cloudTransactions = cloudData.transactions || [];
    const cloudCategories = cloudData.custom_categories || cloudData.customCategories || [];
    const cloudSavingsGoals = cloudData.savings_goals || cloudData.savingsGoals || [];
    const cloudDebts = cloudData.debts || [];
    const cloudReceivables = cloudData.receivables || [];
    const cloudBudgetSettings = cloudData.budget_settings || cloudData.budgetSettings || null;

    // 1. Gabungkan Kategori Kustom
    const deletedCategories = new Set(JSON.parse(localStorage.getItem('transaksiku_deleted_categories') || '[]'));
    const mergedCategoriesMap = new Map();
    cloudCategories.forEach(c => {
        const key = `${c.name.toLowerCase()}_${c.type}`;
        if (!deletedCategories.has(key)) {
            mergedCategoriesMap.set(key, c);
        }
    });
    localCategories.forEach(c => {
        const key = `${c.name.toLowerCase()}_${c.type}`;
        if (!deletedCategories.has(key)) {
            mergedCategoriesMap.set(key, c);
        }
    });
    const mergedCategories = Array.from(mergedCategoriesMap.values());

    // 2. Gabungkan Transaksi
    const deletedTxIds = new Set(JSON.parse(localStorage.getItem('transaksiku_deleted_tx_ids') || '[]'));
    const mergedTxMap = new Map();
    cloudTransactions.forEach(tx => {
        if (!deletedTxIds.has(tx.id)) {
            mergedTxMap.set(tx.id, tx);
        }
    });
    localTransactions.forEach(tx => {
        if (!deletedTxIds.has(tx.id)) {
            mergedTxMap.set(tx.id, tx);
        }
    });
    const mergedTransactions = Array.from(mergedTxMap.values());
    mergedTransactions.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

    // 3. Gabungkan Dompet
    const deletedWalletIds = new Set(JSON.parse(localStorage.getItem('transaksiku_deleted_wallet_ids') || '[]'));
    const mergedWalletsMap = new Map();
    cloudWallets.forEach(w => {
        if (!deletedWalletIds.has(w.id)) {
            mergedWalletsMap.set(w.id, w);
        }
    });
    localWallets.forEach(w => {
        if (!deletedWalletIds.has(w.id)) {
            const existing = mergedWalletsMap.get(w.id);
            if (!existing || (w.updatedAt || w.id) > (existing.updatedAt || existing.id)) {
                mergedWalletsMap.set(w.id, w);
            }
        }
    });
    const mergedWallets = Array.from(mergedWalletsMap.values());

    // 4. Gabungkan Target Tabungan, Hutang, dan Piutang
    const deletedGoalIds = new Set(JSON.parse(localStorage.getItem('transaksiku_deleted_goal_ids') || '[]'));
    const deletedDebtIds = new Set(JSON.parse(localStorage.getItem('transaksiku_deleted_debt_ids') || '[]'));
    const deletedReceivableIds = new Set(JSON.parse(localStorage.getItem('transaksiku_deleted_receivable_ids') || '[]'));

    const mergedSavingsGoals = mergeById(localSavingsGoals, cloudSavingsGoals, deletedGoalIds);
    const mergedDebts = mergeById(localDebts, cloudDebts, deletedDebtIds);
    const mergedReceivables = mergeById(localReceivables, cloudReceivables, deletedReceivableIds);

    // 5. Gabungkan Pengaturan Anggaran
    let mergedBudgetSettings = localBudgetSettings || getDefaultBudgetSettings();
    if (cloudBudgetSettings && (!localBudgetSettings || (cloudBudgetSettings.updatedAt || 0) >= (localBudgetSettings.updatedAt || 0))) {
        mergedBudgetSettings = cloudBudgetSettings;
    }

    return {
        wallets: mergedWallets,
        transactions: mergedTransactions,
        customCategories: mergedCategories,
        savingsGoals: mergedSavingsGoals,
        debts: mergedDebts,
        receivables: mergedReceivables,
        budgetSettings: mergedBudgetSettings
    };
}

// Mengambil data dari cloud ke local storage
async function pullCloudData(userId) {
    showToast('Memuat data dari cloud...');
    try {
        const docRef = db.collection('user_sync').doc(userId);
        const doc = await docRef.get();

        if (doc.exists) {
            const cloudData = doc.data();

            // Periksa apakah cloud mengalami reset baru dari perangkat lain
            const cloudReset = cloudData.last_reset || '';
            const resetKey = getResetKey(userId);
            const localReset = localStorage.getItem(resetKey) || '';

            if (cloudReset && !localReset) {
                // Login baru / localStorage kosong: simpan marker reset dari cloud tanpa menghapus data
                localStorage.setItem(resetKey, cloudReset);
            } else if (cloudReset && localReset && cloudReset > localReset) {
                // Ada reset yang lebih baru dari perangkat lain: terapkan isi cloud (jangan timpa cloud dengan kosong!)
                localStorage.setItem(resetKey, cloudReset);

                clearDeletedSyncMarkers();

                state.wallets = Array.isArray(cloudData.wallets) && cloudData.wallets.length > 0
                    ? cloudData.wallets
                    : getDefaultWallets();
                state.transactions = Array.isArray(cloudData.transactions) ? cloudData.transactions : [];
                state.customCategories = Array.isArray(cloudData.custom_categories)
                    ? cloudData.custom_categories
                    : (Array.isArray(cloudData.customCategories) ? cloudData.customCategories : []);
                state.savingsGoals = Array.isArray(cloudData.savings_goals) ? cloudData.savings_goals : [];
                state.debts = Array.isArray(cloudData.debts) ? cloudData.debts : [];
                state.receivables = Array.isArray(cloudData.receivables) ? cloudData.receivables : [];
                state.budgetSettings = cloudData.budget_settings || getDefaultBudgetSettings();

                localStorage.setItem('keuangan_wallets28', JSON.stringify(state.wallets));
                localStorage.setItem('keuangan_transactions28', JSON.stringify(state.transactions));
                localStorage.setItem('transaksiku_custom_categories', JSON.stringify(state.customCategories));
                localStorage.setItem('transaksiku_savings_goals', JSON.stringify(state.savingsGoals));
                localStorage.setItem('transaksiku_debts', JSON.stringify(state.debts));
                localStorage.setItem('transaksiku_receivables', JSON.stringify(state.receivables));
                localStorage.setItem('transaksiku_budget_settings', JSON.stringify(state.budgetSettings));
                localStorage.removeItem('transaksiku_pending_sync');

                notifyDataChanged();
                showToast('Sinkronisasi reset dari perangkat lain selesai!');
                return;
            }

            const localData = {
                wallets: JSON.parse(localStorage.getItem('keuangan_wallets28') || '[]'),
                transactions: JSON.parse(localStorage.getItem('keuangan_transactions28') || '[]'),
                customCategories: JSON.parse(localStorage.getItem('transaksiku_custom_categories') || '[]'),
                savingsGoals: JSON.parse(localStorage.getItem('transaksiku_savings_goals') || '[]'),
                debts: JSON.parse(localStorage.getItem('transaksiku_debts') || '[]'),
                receivables: JSON.parse(localStorage.getItem('transaksiku_receivables') || '[]'),
                budgetSettings: JSON.parse(localStorage.getItem('transaksiku_budget_settings') || 'null')
            };

            const merged = mergeLocalAndCloud(localData, cloudData);

            state.wallets = merged.wallets;
            state.transactions = merged.transactions;
            state.customCategories = merged.customCategories;
            state.savingsGoals = merged.savingsGoals;
            state.debts = merged.debts;
            state.receivables = merged.receivables;
            state.budgetSettings = merged.budgetSettings;

            localStorage.setItem('keuangan_wallets28', JSON.stringify(state.wallets));
            localStorage.setItem('keuangan_transactions28', JSON.stringify(state.transactions));
            localStorage.setItem('transaksiku_custom_categories', JSON.stringify(state.customCategories));
            localStorage.setItem('transaksiku_savings_goals', JSON.stringify(state.savingsGoals));
            localStorage.setItem('transaksiku_debts', JSON.stringify(state.debts));
            localStorage.setItem('transaksiku_receivables', JSON.stringify(state.receivables));
            localStorage.setItem('transaksiku_budget_settings', JSON.stringify(state.budgetSettings));

            // Bersihkan daftar penghapusan karena data sudah digabung
            clearDeletedSyncMarkers();

            notifyDataChanged();

            // Perbarui cloud dengan hasil penggabungan
            await syncLocalToCloud(userId);
            if (localStorage.getItem('transaksiku_pending_sync') !== 'true') {
                showToast('Sinkronisasi selesai. Data berhasil digabungkan!');
            }
        } else {
            showToast('Membuat backup cloud pertama kali...');
            await syncLocalToCloud(userId);
        }
    } catch (error) {
        console.error('Gagal mengambil data cloud:', error.message);
        localStorage.setItem('transaksiku_pending_sync', 'true');
        const isPermissionErr = error.code === 'permission-denied' || (error.message || '').toLowerCase().includes('permission');
        if (isPermissionErr) {
            showSyncErrorToast('⚠️ Gagal memuat data cloud (izin ditolak / aturan Firestore kedaluwarsa). Jangan logout agar data lokal tidak hilang!');
        } else {
            showSyncErrorToast('Gagal memuat data cloud: ' + error.message);
        }
    }
}

// Mencadangkan data lokal ke cloud
async function syncLocalToCloud(userId) {
    if (isLoggingOut) return;
    if (!userId) {
        const user = auth.currentUser;
        if (!user) return;
        userId = user.uid;
    }

    const walletsData = JSON.parse(localStorage.getItem('keuangan_wallets28') || '[]');
    const transactionsData = JSON.parse(localStorage.getItem('keuangan_transactions28') || '[]');
    const categoriesData = JSON.parse(localStorage.getItem('transaksiku_custom_categories') || '[]');
    const savingsGoalsData = JSON.parse(localStorage.getItem('transaksiku_savings_goals') || '[]');
    const debtsData = JSON.parse(localStorage.getItem('transaksiku_debts') || '[]');
    const receivablesData = JSON.parse(localStorage.getItem('transaksiku_receivables') || '[]');
    const budgetSettingsData = JSON.parse(localStorage.getItem('transaksiku_budget_settings') || 'null') || getDefaultBudgetSettings();
    const lastReset = localStorage.getItem(getResetKey(userId)) || '';

    const payload = {
        user_id: userId,
        wallets: walletsData,
        transactions: transactionsData,
        custom_categories: categoriesData,
        savings_goals: savingsGoalsData,
        debts: debtsData,
        receivables: receivablesData,
        budget_settings: budgetSettingsData,
        updated_at: new Date().toISOString()
    };
    if (lastReset) {
        payload.last_reset = lastReset;
    }

    try {
        await db.collection('user_sync').doc(userId).set(payload, { merge: true });
        localStorage.removeItem('transaksiku_pending_sync');
    } catch (error) {
        console.error('Gagal mencadangkan data:', error.message);
        localStorage.setItem('transaksiku_pending_sync', 'true');
        const isPermissionErr = error.code === 'permission-denied' || (error.message || '').toLowerCase().includes('permission');
        if (isPermissionErr) {
            showSyncErrorToast('⚠️ Backup cloud gagal (izin ditolak / aturan Firestore kedaluwarsa). Data hanya tersimpan lokal — JANGAN logout!');
        } else {
            showSyncErrorToast('⚠️ Gagal mencadangkan data ke cloud: ' + error.message);
        }
    }
}

// Berlangganan perubahan data cloud secara Realtime menggunakan Firestore Snapshot
let unsubscribeRealtime = null;

function areWalletsEqual(arrA, arrB) {
    if (!arrA || !arrB) return false;
    if (arrA.length !== arrB.length) return false;
    for (let i = 0; i < arrA.length; i++) {
        const a = arrA[i];
        const b = arrB[i];
        if (a.id !== b.id || a.name !== b.name || a.balance !== b.balance || a.type !== b.type) {
            return false;
        }
    }
    return true;
}

function areTransactionsEqual(arrA, arrB) {
    if (!arrA || !arrB) return false;
    if (arrA.length !== arrB.length) return false;
    for (let i = 0; i < arrA.length; i++) {
        const a = arrA[i];
        const b = arrB[i];
        if (a.id !== b.id || a.timestamp !== b.timestamp || a.desc !== b.desc || a.mainType !== b.mainType || a.category !== b.category || a.amount !== b.amount || a.walletId !== b.walletId) {
            return false;
        }
    }
    return true;
}

function areCategoriesEqual(arrA, arrB) {
    if (!arrA || !arrB) return false;
    if (arrA.length !== arrB.length) return false;
    for (let i = 0; i < arrA.length; i++) {
        const a = arrA[i];
        const b = arrB[i];
        if (a.name !== b.name || a.icon !== b.icon || a.type !== b.type) {
            return false;
        }
    }
    return true;
}

function areJsonEqual(a, b) {
    return JSON.stringify(a || null) === JSON.stringify(b || null);
}

function subscribeToCloudChanges(userId) {
    if (unsubscribeRealtime) {
        console.log("[SYNC RESET DEBUG] Unsubscribing existing listener.");
        unsubscribeRealtime();
    }

    console.log("[SYNC RESET DEBUG] Subscribing to cloud changes for UID:", userId);
    unsubscribeRealtime = db.collection('user_sync').doc(userId).onSnapshot((doc) => {
        if (doc.exists) {
            const cloudData = doc.data();

            // Periksa apakah cloud mengalami reset baru dari perangkat lain
            const cloudReset = cloudData.last_reset || '';
            const resetKey = getResetKey(userId);
            const localReset = localStorage.getItem(resetKey) || '';
            console.log(`[SYNC RESET DEBUG] Snapshot received. cloudReset: "${cloudReset}", localReset: "${localReset}"`);

            if (cloudReset && !localReset) {
                localStorage.setItem(resetKey, cloudReset);
            } else if (cloudReset && localReset && cloudReset > localReset) {
                console.log("[SYNC RESET DEBUG] Newer reset triggered on another device! Applying cloud state...");
                localStorage.setItem(resetKey, cloudReset);

                clearDeletedSyncMarkers();

                state.wallets = Array.isArray(cloudData.wallets) && cloudData.wallets.length > 0
                    ? cloudData.wallets
                    : getDefaultWallets();
                state.transactions = Array.isArray(cloudData.transactions) ? cloudData.transactions : [];
                state.customCategories = Array.isArray(cloudData.custom_categories)
                    ? cloudData.custom_categories
                    : (Array.isArray(cloudData.customCategories) ? cloudData.customCategories : []);
                state.savingsGoals = Array.isArray(cloudData.savings_goals) ? cloudData.savings_goals : [];
                state.debts = Array.isArray(cloudData.debts) ? cloudData.debts : [];
                state.receivables = Array.isArray(cloudData.receivables) ? cloudData.receivables : [];
                state.budgetSettings = cloudData.budget_settings || getDefaultBudgetSettings();

                localStorage.setItem('keuangan_wallets28', JSON.stringify(state.wallets));
                localStorage.setItem('keuangan_transactions28', JSON.stringify(state.transactions));
                localStorage.setItem('transaksiku_custom_categories', JSON.stringify(state.customCategories));
                localStorage.setItem('transaksiku_savings_goals', JSON.stringify(state.savingsGoals));
                localStorage.setItem('transaksiku_debts', JSON.stringify(state.debts));
                localStorage.setItem('transaksiku_receivables', JSON.stringify(state.receivables));
                localStorage.setItem('transaksiku_budget_settings', JSON.stringify(state.budgetSettings));
                localStorage.removeItem('transaksiku_pending_sync');

                notifyDataChanged();
                console.log("[SYNC RESET DEBUG] Local state updated from reset cloud snapshot.");
                return; // Stop here, no merge or upload back!
            }

            const localData = {
                wallets: JSON.parse(localStorage.getItem('keuangan_wallets28') || '[]'),
                transactions: JSON.parse(localStorage.getItem('keuangan_transactions28') || '[]'),
                customCategories: JSON.parse(localStorage.getItem('transaksiku_custom_categories') || '[]'),
                savingsGoals: JSON.parse(localStorage.getItem('transaksiku_savings_goals') || '[]'),
                debts: JSON.parse(localStorage.getItem('transaksiku_debts') || '[]'),
                receivables: JSON.parse(localStorage.getItem('transaksiku_receivables') || '[]'),
                budgetSettings: JSON.parse(localStorage.getItem('transaksiku_budget_settings') || 'null')
            };

            const merged = mergeLocalAndCloud(localData, cloudData);

            const hasChanges =
                !areTransactionsEqual(localData.transactions, merged.transactions) ||
                !areWalletsEqual(localData.wallets, merged.wallets) ||
                !areCategoriesEqual(localData.customCategories, merged.customCategories) ||
                !areJsonEqual(localData.savingsGoals, merged.savingsGoals) ||
                !areJsonEqual(localData.debts, merged.debts) ||
                !areJsonEqual(localData.receivables, merged.receivables) ||
                !areJsonEqual(localData.budgetSettings, merged.budgetSettings);

            if (hasChanges) {
                console.log("[SYNC RESET DEBUG] Changes detected. Updating local storage.");
                localStorage.setItem('keuangan_wallets28', JSON.stringify(merged.wallets));
                localStorage.setItem('keuangan_transactions28', JSON.stringify(merged.transactions));
                localStorage.setItem('transaksiku_custom_categories', JSON.stringify(merged.customCategories));
                localStorage.setItem('transaksiku_savings_goals', JSON.stringify(merged.savingsGoals));
                localStorage.setItem('transaksiku_debts', JSON.stringify(merged.debts));
                localStorage.setItem('transaksiku_receivables', JSON.stringify(merged.receivables));
                localStorage.setItem('transaksiku_budget_settings', JSON.stringify(merged.budgetSettings));

                state.wallets = merged.wallets;
                state.transactions = merged.transactions;
                state.customCategories = merged.customCategories;
                state.savingsGoals = merged.savingsGoals;
                state.debts = merged.debts;
                state.receivables = merged.receivables;
                state.budgetSettings = merged.budgetSettings;

                // Bersihkan daftar penghapusan karena data sudah digabung
                clearDeletedSyncMarkers();

                notifyDataChanged();

                // Cek apakah data cloud tertinggal dibanding hasil penggabungan kita (misal karena offline changes)
                const cloudWallets = cloudData.wallets || [];
                const cloudTransactions = cloudData.transactions || [];
                const cloudCategories = cloudData.custom_categories || [];
                const cloudSavingsGoals = cloudData.savings_goals || [];
                const cloudDebts = cloudData.debts || [];
                const cloudReceivables = cloudData.receivables || [];
                const cloudBudgetSettings = cloudData.budget_settings || null;

                const needsUpload =
                    !areWalletsEqual(cloudWallets, merged.wallets) ||
                    !areTransactionsEqual(cloudTransactions, merged.transactions) ||
                    !areCategoriesEqual(cloudCategories, merged.customCategories) ||
                    !areJsonEqual(cloudSavingsGoals, merged.savingsGoals) ||
                    !areJsonEqual(cloudDebts, merged.debts) ||
                    !areJsonEqual(cloudReceivables, merged.receivables) ||
                    !areJsonEqual(cloudBudgetSettings, merged.budgetSettings);

                if (needsUpload) {
                    console.log("[SYNC RESET DEBUG] Cloud needs upload. Syncing local to cloud.");
                    syncLocalToCloud(userId).catch(err => console.error('Cloud sync from listener failed:', err));
                }
            }
        }
    }, (error) => {
        console.error('Realtime sync error:', error);
        localStorage.setItem('transaksiku_pending_sync', 'true');
        const isPermissionErr = error.code === 'permission-denied' || (error.message || '').toLowerCase().includes('permission');
        if (isPermissionErr) {
            showSyncErrorToast('⚠️ Koneksi cloud terputus (izin ditolak / aturan Firestore kedaluwarsa). Jangan logout!');
        }
    });
}

function setUnsubscribeRealtime(val) {
    unsubscribeRealtime = val;
}

async function clearAllDataCloudAndLocal() {
    if (unsubscribeRealtime) {
        console.log("[SYNC RESET DEBUG] Unsubscribing existing listener.");
        unsubscribeRealtime();
        unsubscribeRealtime = null;
    }

    const resetTimestamp = new Date().toISOString();
    console.log("[SYNC RESET DEBUG] Initializing clearAllDataCloudAndLocal with timestamp:", resetTimestamp);

    const activeUser = auth ? auth.currentUser : null;
    const resetKey = getResetKey(activeUser ? activeUser.uid : null);

    localStorage.setItem('transaksiku_resetting', 'true');
    localStorage.setItem(resetKey, resetTimestamp);

    localStorage.removeItem('keuangan_wallets28');
    localStorage.removeItem('keuangan_transactions28');
    localStorage.removeItem('transaksiku_custom_categories');
    localStorage.removeItem('transaksiku_savings_goals');
    localStorage.removeItem('transaksiku_debts');
    localStorage.removeItem('transaksiku_receivables');
    localStorage.removeItem('transaksiku_budget_settings');
    localStorage.removeItem('transaksiku_hide_balances');
    localStorage.removeItem('transaksiku_pending_sync');
    clearDeletedSyncMarkers();

    state.wallets = getDefaultWallets();
    state.transactions = [];
    state.customCategories = [];
    state.savingsGoals = [];
    state.debts = [];
    state.receivables = [];
    state.budgetSettings = getDefaultBudgetSettings();

    // Tulis langsung data default bersih ke localStorage agar state lokal sinkron
    localStorage.setItem('keuangan_wallets28', JSON.stringify(state.wallets));
    localStorage.setItem('keuangan_transactions28', JSON.stringify(state.transactions));
    localStorage.setItem('transaksiku_custom_categories', JSON.stringify(state.customCategories));
    localStorage.setItem('transaksiku_savings_goals', JSON.stringify(state.savingsGoals));
    localStorage.setItem('transaksiku_debts', JSON.stringify(state.debts));
    localStorage.setItem('transaksiku_receivables', JSON.stringify(state.receivables));
    localStorage.setItem('transaksiku_budget_settings', JSON.stringify(state.budgetSettings));

    notifyDataChanged();

    if (localStorage.getItem('transaksiku_user_logged_in') === 'true') {
        const user = auth.currentUser;
        if (user && db && typeof db.collection === 'function') {
            console.log("[SYNC RESET DEBUG] Writing empty/default state to cloud with last_reset:", resetTimestamp);
            // Tulis data default ke cloud (bukan array kosong agar tipe data setara dengan lokal) beserta last_reset
            await db.collection('user_sync').doc(user.uid).set({
                user_id: user.uid,
                wallets: state.wallets,
                transactions: [],
                custom_categories: [],
                savings_goals: [],
                debts: [],
                receivables: [],
                budget_settings: state.budgetSettings,
                last_reset: resetTimestamp,
                updated_at: resetTimestamp
            });

            // Tunggu hingga Firestore menyelesaikan proses sinkronisasi antrean ke server
            if (typeof db.waitForPendingWrites === 'function') {
                try {
                    console.log("[SYNC RESET DEBUG] Waiting for pending writes...");
                    await Promise.race([
                        db.waitForPendingWrites(),
                        new Promise(resolve => setTimeout(resolve, 3000))
                    ]);
                } catch (e) {
                    console.warn("Firestore pending writes timeout:", e);
                }
            }

            // Aktifkan kembali listener setelah data server bersih
            console.log("[SYNC RESET DEBUG] Resubscribing to cloud listener.");
            subscribeToCloudChanges(user.uid);
        }
    }

    localStorage.removeItem('transaksiku_resetting');
    console.log("[SYNC RESET DEBUG] clearAllDataCloudAndLocal completed.");
}

window.clearAllDataCloudAndLocal = clearAllDataCloudAndLocal;

// --- SAVINGS GOALS (TARGET TABUNGAN & IMPIAN) FUNCTIONS ---
function addSavingsGoal(goalData) {
    if (!state.savingsGoals) state.savingsGoals = [];
    const centralWallet = getOrCreateCentralSavingsWallet();
    const newGoal = {
        id: 'goal_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
        name: goalData.name || 'Target Tanpa Nama',
        targetAmount: Number(goalData.targetAmount) || 0,
        currentAmount: Number(goalData.currentAmount) || 0,
        targetDate: goalData.targetDate || '',
        categoryIcon: goalData.categoryIcon || '🎯',
        notes: goalData.notes || '',
        history: [],
        createdAt: Date.now(),
        updatedAt: Date.now()
    };
    if (newGoal.currentAmount > 0) {
        centralWallet.balance = (Number(centralWallet.balance) || 0) + newGoal.currentAmount;
        newGoal.history.push({
            id: 'gh_' + Date.now(),
            type: 'deposit',
            amount: newGoal.currentAmount,
            date: new Date().toISOString().split('T')[0],
            note: 'Saldo awal target'
        });
    }
    state.savingsGoals.push(newGoal);
    saveData();
    return newGoal;
}

function updateSavingsGoal(id, updatedFields) {
    if (!state.savingsGoals) return null;
    const index = state.savingsGoals.findIndex(g => g.id === id);
    if (index !== -1) {
        state.savingsGoals[index] = {
            ...state.savingsGoals[index],
            ...updatedFields,
            updatedAt: Date.now()
        };
        saveData();
        return state.savingsGoals[index];
    }
    return null;
}

function deleteSavingsGoal(id) {
    if (!state.savingsGoals) return;
    state.savingsGoals = state.savingsGoals.filter(g => g.id !== id);
    const deletedGoalIds = JSON.parse(localStorage.getItem('transaksiku_deleted_goal_ids') || '[]');
    if (!deletedGoalIds.includes(id)) {
        deletedGoalIds.push(id);
        localStorage.setItem('transaksiku_deleted_goal_ids', JSON.stringify(deletedGoalIds));
    }
    // Jika semua target tabungan sudah dihapus dan kantong impian sudah kosong (saldo 0), bersihkan dari daftar dompet
    if (state.savingsGoals.length === 0) {
        state.wallets = (state.wallets || []).filter(w => !((w.id === 999001 || w.name === '🐷 Tabungan Impian') && w.balance === 0));
    }
    saveData();
}

function getOrCreateCentralSavingsWallet() {
    if (!Array.isArray(state.wallets)) state.wallets = [];
    let w = state.wallets.find(wal => wal.id === 999001 || wal.name === '🐷 Tabungan Impian');
    if (!w) {
        const maxOrder = state.wallets.reduce((max, item) => Math.max(max, item.order !== undefined ? item.order : -1), -1);
        w = { id: 999001, name: '🐷 Tabungan Impian', type: 'invest', balance: 0, order: maxOrder + 1 };
        state.wallets.push(w);
    }
    return w;
}

function addGoalTransaction(goalId, { type, amount, walletId, note }) {
    if (!state.savingsGoals) return false;
    const goal = state.savingsGoals.find(g => g.id === goalId);
    if (!goal) return false;

    const numAmount = Number(amount);
    if (isNaN(numAmount) || numAmount <= 0) return false;

    const centralSavingsWallet = getOrCreateCentralSavingsWallet();

    if (type === 'deposit') {
        goal.currentAmount = (goal.currentAmount || 0) + numAmount;
        centralSavingsWallet.balance += numAmount;

        if (walletId) {
            const wallet = state.wallets.find(w => w.id == walletId);
            if (wallet) {
                wallet.balance -= numAmount;
                state.transactions.unshift({
                    id: Date.now(),
                    mainType: 'transfer',
                    type: 'transfer',
                    amount: numAmount,
                    category: 'Investasi / Top Up Portofolio',
                    walletId: Number(walletId),
                    fromId: Number(walletId),
                    toId: centralSavingsWallet.id,
                    walletName: `${wallet.name} ➔ ${centralSavingsWallet.name}`,
                    date: new Date().toISOString().split('T')[0],
                    desc: `Setoran Target Impian: ${goal.name}` + (note ? ` (${note})` : ''),
                    note: `Setoran Target Impian: ${goal.name}` + (note ? ` (${note})` : ''),
                    timestamp: Date.now()
                });
            }
        }
    } else if (type === 'withdraw') {
        goal.currentAmount = Math.max(0, (goal.currentAmount || 0) - numAmount);
        centralSavingsWallet.balance = Math.max(0, centralSavingsWallet.balance - numAmount);

        if (walletId) {
            const wallet = state.wallets.find(w => w.id == walletId);
            if (wallet) {
                wallet.balance += numAmount;
                state.transactions.unshift({
                    id: Date.now(),
                    mainType: 'transfer',
                    type: 'transfer',
                    amount: numAmount,
                    category: 'Penarikan Investasi',
                    walletId: Number(walletId),
                    fromId: centralSavingsWallet.id,
                    toId: Number(walletId),
                    walletName: `${centralSavingsWallet.name} ➔ ${wallet.name}`,
                    date: new Date().toISOString().split('T')[0],
                    desc: `Penarikan Target Impian: ${goal.name}` + (note ? ` (${note})` : ''),
                    note: `Penarikan Target Impian: ${goal.name}` + (note ? ` (${note})` : ''),
                    timestamp: Date.now()
                });
            }
        }
    } else if (type === 'purchase') {
        const purchaseAmt = numAmount;
        centralSavingsWallet.balance = Math.max(0, centralSavingsWallet.balance - purchaseAmt);
        goal.currentAmount = Math.max(0, (goal.currentAmount || 0) - purchaseAmt);
        goal.status = 'completed';

        state.transactions.unshift({
            id: Date.now(),
            mainType: 'expense',
            type: 'expense',
            amount: purchaseAmt,
            category: 'Belanja Keinginan',
            walletId: centralSavingsWallet.id,
            walletName: centralSavingsWallet.name,
            date: new Date().toISOString().split('T')[0],
            desc: `Pembelian Barang Impian: ${goal.name}` + (note ? ` (${note})` : ''),
            note: `Pembelian Barang Impian: ${goal.name}` + (note ? ` (${note})` : ''),
            timestamp: Date.now()
        });
    }

    if (!goal.history) goal.history = [];
    goal.history.unshift({
        id: 'gh_' + Date.now(),
        type: type,
        amount: numAmount,
        walletId: walletId || null,
        date: new Date().toISOString().split('T')[0],
        note: note || ''
    });

    goal.updatedAt = Date.now();
    saveData();
    return true;
}

window.addSavingsGoal = addSavingsGoal;
window.updateSavingsGoal = updateSavingsGoal;
window.deleteSavingsGoal = deleteSavingsGoal;
window.addGoalTransaction = addGoalTransaction;

// --- DEBT (HUTANG) FUNCTIONS ---
function addDebt(debtData) {
    if (!state.debts) state.debts = [];
    const newDebt = {
        id: 'debt_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
        name: debtData.name || 'Hutang Tanpa Nama',
        category: debtData.category || 'Pinjaman Pribadi',
        totalAmount: Number(debtData.totalAmount) || 0,
        paidAmount: Number(debtData.paidAmount) || 0,
        monthlyTarget: Number(debtData.monthlyTarget) || 0,
        dueDay: Number(debtData.dueDay) || null,
        notes: debtData.notes || '',
        history: [],
        createdAt: Date.now(),
        updatedAt: Date.now()
    };

    if (newDebt.paidAmount > 0) {
        newDebt.history.push({
            id: 'dh_' + Date.now(),
            amount: newDebt.paidAmount,
            date: new Date().toISOString().split('T')[0],
            note: 'Pembayaran awal / DP'
        });
    }

    if (debtData.walletId) {
        const wallet = state.wallets.find(w => w.id == debtData.walletId);
        if (wallet) {
            wallet.balance += newDebt.totalAmount;
            const now = new Date();
            const dateStr = now.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
            state.transactions.unshift({
                id: Date.now(),
                timestamp: now.getTime(),
                date: dateStr,
                desc: `Pencairan Hutang: ${newDebt.name}`,
                mainType: 'income',
                category: 'Hutang & Pinjaman',
                amount: newDebt.totalAmount,
                walletName: wallet.name,
                walletId: Number(debtData.walletId)
            });
        }
    }

    state.debts.push(newDebt);
    saveData();
    return newDebt;
}

function updateDebt(id, updatedFields) {
    if (!state.debts) return null;
    const index = state.debts.findIndex(d => d.id === id);
    if (index !== -1) {
        state.debts[index] = {
            ...state.debts[index],
            ...updatedFields,
            updatedAt: Date.now()
        };
        saveData();
        return state.debts[index];
    }
    return null;
}

function deleteDebt(id) {
    if (!state.debts) return;
    state.debts = state.debts.filter(d => d.id !== id);
    const deletedDebtIds = JSON.parse(localStorage.getItem('transaksiku_deleted_debt_ids') || '[]');
    if (!deletedDebtIds.includes(id)) {
        deletedDebtIds.push(id);
        localStorage.setItem('transaksiku_deleted_debt_ids', JSON.stringify(deletedDebtIds));
    }
    saveData();
}

function addDebtPayment(debtId, { amount, walletId, note }) {
    if (!state.debts) return false;
    const debt = state.debts.find(d => d.id === debtId);
    if (!debt) return false;

    const numAmount = Number(amount);
    if (isNaN(numAmount) || numAmount <= 0) return false;

    debt.paidAmount = (debt.paidAmount || 0) + numAmount;

    if (walletId) {
        const wallet = state.wallets.find(w => w.id == walletId);
        if (wallet) {
            wallet.balance -= numAmount;
            const now = new Date();
            const dateStr = now.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
            state.transactions.unshift({
                id: Date.now(),
                timestamp: now.getTime(),
                date: dateStr,
                desc: `Pembayaran Cicilan: ${debt.name}` + (note ? ` (${note})` : ''),
                mainType: 'expense',
                category: 'Pembayaran Hutang',
                amount: numAmount,
                walletName: wallet.name,
                walletId: Number(walletId)
            });
        }
    }

    if (!debt.history) debt.history = [];
    debt.history.unshift({
        id: 'dh_' + Date.now(),
        amount: numAmount,
        walletId: walletId || null,
        date: new Date().toISOString().split('T')[0],
        note: note || ''
    });

    debt.updatedAt = Date.now();
    saveData();
    return true;
}

// --- RECEIVABLE (PIUTANG) FUNCTIONS ---
function addReceivable(receivableData) {
    if (!state.receivables) state.receivables = [];
    const newReceivable = {
        id: 'rec_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
        name: receivableData.name || 'Piutang Tanpa Nama',
        debtorName: receivableData.debtorName || receivableData.name || 'Peminjam',
        totalAmount: Number(receivableData.totalAmount) || 0,
        receivedAmount: Number(receivableData.receivedAmount) || 0,
        dueDate: receivableData.dueDate || '',
        notes: receivableData.notes || '',
        history: [],
        createdAt: Date.now(),
        updatedAt: Date.now()
    };

    if (newReceivable.receivedAmount > 0) {
        newReceivable.history.push({
            id: 'rh_' + Date.now(),
            amount: newReceivable.receivedAmount,
            date: new Date().toISOString().split('T')[0],
            note: 'Pembayaran awal'
        });
    }

    if (receivableData.walletId) {
        const wallet = state.wallets.find(w => w.id == receivableData.walletId);
        if (wallet) {
            wallet.balance -= newReceivable.totalAmount;
            const now = new Date();
            const dateStr = now.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
            state.transactions.unshift({
                id: Date.now(),
                timestamp: now.getTime(),
                date: dateStr,
                desc: `Pemberian Piutang ke ${newReceivable.debtorName}: ${newReceivable.name}`,
                mainType: 'expense',
                category: 'Piutang & Pinjaman Diberikan',
                amount: newReceivable.totalAmount,
                walletName: wallet.name,
                walletId: Number(receivableData.walletId)
            });
        }
    }

    state.receivables.push(newReceivable);
    saveData();
    return newReceivable;
}

function updateReceivable(id, updatedFields) {
    if (!state.receivables) return null;
    const index = state.receivables.findIndex(r => r.id === id);
    if (index !== -1) {
        state.receivables[index] = {
            ...state.receivables[index],
            ...updatedFields,
            updatedAt: Date.now()
        };
        saveData();
        return state.receivables[index];
    }
    return null;
}

function deleteReceivable(id) {
    if (!state.receivables) return;
    state.receivables = state.receivables.filter(r => r.id !== id);
    const deletedReceivableIds = JSON.parse(localStorage.getItem('transaksiku_deleted_receivable_ids') || '[]');
    if (!deletedReceivableIds.includes(id)) {
        deletedReceivableIds.push(id);
        localStorage.setItem('transaksiku_deleted_receivable_ids', JSON.stringify(deletedReceivableIds));
    }
    saveData();
}

function addReceivablePayment(receivableId, { amount, walletId, note }) {
    if (!state.receivables) return false;
    const receivable = state.receivables.find(r => r.id === receivableId);
    if (!receivable) return false;

    const numAmount = Number(amount);
    if (isNaN(numAmount) || numAmount <= 0) return false;

    receivable.receivedAmount = (receivable.receivedAmount || 0) + numAmount;

    if (walletId) {
        const wallet = state.wallets.find(w => w.id == walletId);
        if (wallet) {
            wallet.balance += numAmount;
            const now = new Date();
            const dateStr = now.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
            state.transactions.unshift({
                id: Date.now(),
                timestamp: now.getTime(),
                date: dateStr,
                desc: `Penerimaan Pelunasan dari ${receivable.debtorName}: ${receivable.name}` + (note ? ` (${note})` : ''),
                mainType: 'income',
                category: 'Pelunasan Piutang',
                amount: numAmount,
                walletName: wallet.name,
                walletId: Number(walletId)
            });
        }
    }

    if (!receivable.history) receivable.history = [];
    receivable.history.unshift({
        id: 'rh_' + Date.now(),
        amount: numAmount,
        walletId: walletId || null,
        date: new Date().toISOString().split('T')[0],
        note: note || ''
    });

    receivable.updatedAt = Date.now();
    saveData();
    return true;
}

window.addDebt = addDebt;
window.updateDebt = updateDebt;
window.deleteDebt = deleteDebt;
window.addDebtPayment = addDebtPayment;
window.addReceivable = addReceivable;
window.updateReceivable = updateReceivable;
window.deleteReceivable = deleteReceivable;
window.addReceivablePayment = addReceivablePayment;
