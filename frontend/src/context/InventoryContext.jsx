import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import { api } from '../services/api';

const InventoryContext = createContext(null);

export const InventoryProvider = ({ children }) => {
  const [products, setProducts] = useState([]);
  const [loans, setLoans] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [insights, setInsights] = useState(null);
  const [loading, setLoading] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState(null);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);

  const [filters, setFilters] = useState({
    search: '',
    category: 'ALL',
    stock_status: 'ALL',
    loanStatus: 'active', // 'active' | 'overdue' | 'returned' | 'all'
    loanSearch: '',
    txType: 'ALL',
    txSearch: '',
  });

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [productsRes, loansRes, txRes, insightsRes] = await Promise.all([
        api.getProducts(),
        api.getLoans({ status: 'all', limit: 300 }),
        api.getTransactions({ limit: 300 }),
        api.getInsights(),
      ]);
      setProducts(productsRes.products || []);
      setLoans(loansRes.loans || []);
      setTransactions(txRes.transactions || []);
      setInsights(insightsRes || null);
      setLastSyncedAt(new Date());
    } catch (err) {
      setError(err.message || 'Failed to load lab inventory data.');
    } finally {
      setLoading(false);
    }
  }, []);

  const addProduct = useCallback(async (formData) => {
    setMutating(true);
    setError(null);
    try {
      const res = await api.createProduct(formData);
      await refreshAll();
      return { success: true, product: res.product };
    } catch (err) {
      const message = err.message || 'Failed to add lab item.';
      setError(message);
      return { success: false, error: message };
    } finally {
      setMutating(false);
    }
  }, [refreshAll]);

  const editProduct = useCallback(async (id, formData) => {
    setMutating(true);
    setError(null);
    try {
      const res = await api.updateProduct(id, formData);
      await refreshAll();
      return { success: true, product: res.product };
    } catch (err) {
      const message = err.message || 'Failed to update lab item.';
      setError(message);
      return { success: false, error: message };
    } finally {
      setMutating(false);
    }
  }, [refreshAll]);

  const removeProduct = useCallback(async (id) => {
    setMutating(true);
    setError(null);
    try {
      await api.deleteProduct(id);
      await refreshAll();
      return { success: true };
    } catch (err) {
      const message = err.message || 'Failed to delete lab item.';
      setError(message);
      return { success: false, error: message };
    } finally {
      setMutating(false);
    }
  }, [refreshAll]);

  const borrowProduct = useCallback(async (payload) => {
    setMutating(true);
    setError(null);
    try {
      const res = await api.createLoan(payload);
      await refreshAll();
      return { success: true, ...res };
    } catch (err) {
      const message = err.message || 'Failed to record borrow.';
      setError(message);
      return { success: false, error: message };
    } finally {
      setMutating(false);
    }
  }, [refreshAll]);

  const markLoanReturned = useCallback(async (loanId, payload = {}) => {
    setMutating(true);
    setError(null);
    try {
      const res = await api.returnLoan(loanId, payload);
      await refreshAll();
      return { success: true, ...res };
    } catch (err) {
      const message = err.message || 'Failed to mark item as returned.';
      setError(message);
      return { success: false, error: message };
    } finally {
      setMutating(false);
    }
  }, [refreshAll]);

  const recordTransaction = useCallback(async (productId, payload) => {
    setMutating(true);
    setError(null);
    try {
      const res = await api.createTransaction(productId, payload);
      await refreshAll();
      return { success: true, ...res };
    } catch (err) {
      const message = err.message || 'Failed to record stock update.';
      setError(message);
      return { success: false, error: message };
    } finally {
      setMutating(false);
    }
  }, [refreshAll]);

  const categories = useMemo(() => {
    const set = new Set();
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ['ALL', ...Array.from(set).sort()];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return products.filter((p) => {
      if (filters.category !== 'ALL' && p.category !== filters.category) return false;
      if (filters.stock_status !== 'ALL' && p.stock_status !== filters.stock_status) return false;
      if (q) {
        const hay = `${p.name} ${p.sku || ''} ${p.category || ''} ${p.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, filters.search, filters.category, filters.stock_status]);

  const filteredLoans = useMemo(() => {
    const q = filters.loanSearch.trim().toLowerCase();
    return loans.filter((l) => {
      if (filters.loanStatus === 'active' && l.status === 'returned') return false;
      if (filters.loanStatus === 'overdue' && l.due_status !== 'overdue') return false;
      if (filters.loanStatus === 'returned' && l.status !== 'returned') return false;
      if (q) {
        const hay = `${l.product_name} ${l.product_sku || ''} ${l.borrower_name || ''} ${l.borrower_phone || ''} ${l.note || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [loans, filters.loanStatus, filters.loanSearch]);

  const activeLoansCount = useMemo(
    () => loans.filter((l) => l.status !== 'returned').length,
    [loans]
  );

  const filteredTransactions = useMemo(() => {
    const q = filters.txSearch.trim().toLowerCase();
    return transactions.filter((t) => {
      if (filters.txType !== 'ALL' && t.type !== filters.txType) return false;
      if (q) {
        const hay = `${t.product_name} ${t.product_sku || ''} ${t.party || ''} ${t.borrower_name || ''} ${t.borrower_phone || ''} ${t.note || ''} ${t.performed_by || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, filters.txType, filters.txSearch]);

  const updateFilter = useCallback((key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const value = useMemo(() => ({
    products,
    filteredProducts,
    loans,
    filteredLoans,
    activeLoansCount,
    transactions,
    filteredTransactions,
    insights,
    categories,
    filters,
    loading,
    mutating,
    error,
    lastSyncedAt,
    refreshAll,
    addProduct,
    editProduct,
    removeProduct,
    borrowProduct,
    markLoanReturned,
    recordTransaction,
    updateFilter,
    clearError,
  }), [
    products,
    filteredProducts,
    loans,
    filteredLoans,
    activeLoansCount,
    transactions,
    filteredTransactions,
    insights,
    categories,
    filters,
    loading,
    mutating,
    error,
    lastSyncedAt,
    refreshAll,
    addProduct,
    editProduct,
    removeProduct,
    borrowProduct,
    markLoanReturned,
    recordTransaction,
    updateFilter,
    clearError,
  ]);

  return (
    <InventoryContext.Provider value={value}>
      {children}
    </InventoryContext.Provider>
  );
};

export const useInventory = () => {
  const ctx = useContext(InventoryContext);
  if (!ctx) {
    throw new Error('useInventory must be used within an InventoryProvider');
  }
  return ctx;
};
