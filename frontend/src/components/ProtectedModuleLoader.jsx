import React, { useEffect, useState } from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import * as ReactPDF from '@react-pdf/renderer';
import * as LucideReact from 'lucide-react';
import { getAuthToken } from '../services/api';

const moduleCache = new Map();

export function clearProtectedModuleCache() {
  moduleCache.clear();
  if (typeof window !== 'undefined' && window.__HEXHIVE_SHARED__) {
    delete window.__HEXHIVE_SHARED__;
  }
}

function ensureSharedRuntime() {
  if (typeof window === 'undefined') return;
  window.__HEXHIVE_SHARED__ = {
    React,
    jsxRuntime,
    ReactPDF,
    LucideReact,
    getAuthToken,
  };
}

async function fetchProtectedModule(moduleName) {
  const token = getAuthToken();
  if (!token) {
    throw new Error('Admin authentication is required to load this module.');
  }

  const cacheKey = `${moduleName}:${token.slice(-12)}`;
  if (moduleCache.has(cacheKey)) {
    return moduleCache.get(cacheKey);
  }

  const API_BASE = import.meta.env.VITE_API_URL || '';
  const response = await fetch(`${API_BASE}/api/admin/modules/${moduleName}.js`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    cache: 'no-store',
  });

  if (!response.ok) {
    let detail = `Failed to load ${moduleName} module (${response.status}).`;
    try {
      const errJson = await response.json();
      if (errJson?.detail) detail = errJson.detail;
    } catch {
      // ignore non-JSON body
    }
    throw new Error(detail);
  }

  ensureSharedRuntime();
  const code = await response.text();
  const blob = new Blob([code], { type: 'text/javascript' });
  const blobUrl = URL.createObjectURL(blob);

  try {
    const mod = await import(/* @vite-ignore */ blobUrl);
    const Component = mod?.default;
    if (!Component) {
      throw new Error(`Module '${moduleName}' did not export a default React component.`);
    }
    moduleCache.set(cacheKey, Component);
    return Component;
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

const ProtectedModuleLoader = ({ moduleName, label }) => {
  const [Component, setComponent] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    fetchProtectedModule(moduleName)
      .then((LoadedComponent) => {
        if (active) {
          setComponent(() => LoadedComponent);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.message || 'Unable to load admin module.');
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [moduleName, attempt]);

  if (loading) {
    return (
      <div className="flex flex-col justify-center items-center h-[60vh] gap-4">
        <div className="w-12 h-12 rounded-full border-4 border-accent/20 border-t-accent animate-spin" />
        <p className="text-sm font-medium text-gray-500 dark:text-gray-400">
          Loading secure {label || moduleName} module...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col justify-center items-center h-[60vh] px-4 text-center">
        <div className="glass-panel p-8 max-w-md w-full border border-red-200 dark:border-red-800 rounded-2xl">
          <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-2">
            Could not load {label || moduleName}
          </h2>
          <p className="text-sm text-red-600 dark:text-red-400 mb-6">{error}</p>
          <button
            onClick={() => setAttempt((a) => a + 1)}
            className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-accent text-white hover:bg-accent-light transition"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return Component ? <Component /> : null;
};

export default ProtectedModuleLoader;
