import React, { createContext, useState, useContext, useEffect, useCallback } from 'react';
import Cookies from 'js-cookie';
import { api, getAuthToken, setAuthToken } from '../services/api';
import { clearProtectedModuleCache } from '../components/ProtectedModuleLoader';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    const clearSession = useCallback(() => {
        setUser(null);
        setAuthToken(null);
        Cookies.remove('hexhive_user');
        clearProtectedModuleCache();
    }, []);

    useEffect(() => {
        let isMounted = true;

        const verifySession = async () => {
            const token = getAuthToken();
            if (!token) {
                Cookies.remove('hexhive_user');
                if (isMounted) setLoading(false);
                return;
            }

            try {
                const data = await api.me();
                if (isMounted && data?.user) {
                    setUser(data.user);
                    Cookies.set('hexhive_user', JSON.stringify(data.user), { expires: 3, sameSite: 'Lax' });
                }
            } catch (err) {
                if (err.status === 401 || err.status === 403) {
                    clearSession();
                } else {
                    // Backend temporarily unreachable: clear only if no cached user
                    const savedUser = Cookies.get('hexhive_user');
                    if (savedUser) {
                        try {
                            if (isMounted) setUser(JSON.parse(savedUser));
                        } catch {
                            clearSession();
                        }
                    } else {
                        clearSession();
                    }
                }
            } finally {
                if (isMounted) setLoading(false);
            }
        };

        verifySession();
        return () => {
            isMounted = false;
        };
    }, [clearSession]);

    const login = useCallback(async (username, password) => {
        try {
            const data = await api.login(username, password);
            if (data?.access_token && data?.user) {
                setAuthToken(data.access_token);
                setUser(data.user);
                Cookies.set('hexhive_user', JSON.stringify(data.user), { expires: 3, sameSite: 'Lax' });
                return { success: true, user: data.user };
            }
            return { success: false, error: 'Unexpected response from server.' };
        } catch (err) {
            return { success: false, error: err.message || 'Invalid credentials.' };
        }
    }, []);

    const logout = useCallback(async () => {
        try {
            await api.logout();
        } catch {
            // Proceed with local sign-out even if server is unreachable
        }
        clearSession();
    }, [clearSession]);

    return (
        <AuthContext.Provider value={{ user, login, logout, loading }}>
            {!loading && children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => useContext(AuthContext);
