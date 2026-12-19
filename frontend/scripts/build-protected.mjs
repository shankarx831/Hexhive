import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.resolve(import.meta.dirname, '..');
const outDir = path.join(rootDir, '..', 'backend', 'protected_modules');
fs.mkdirSync(outDir, { recursive: true });

const sharedModules = {
  'react': 'window.__HEXHIVE_SHARED__.React',
  'react/jsx-runtime': 'window.__HEXHIVE_SHARED__.jsxRuntime',
  '@react-pdf/renderer': 'window.__HEXHIVE_SHARED__.ReactPDF',
  'lucide-react': 'window.__HEXHIVE_SHARED__.LucideReact',
};

const sharedExternalsPlugin = {
  name: 'hexhive-shared-externals',
  setup(buildApi) {
    for (const [pkgName, globalExpr] of Object.entries(sharedModules)) {
      const escaped = pkgName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const filter = new RegExp(`^${escaped}$`);
      buildApi.onResolve({ filter }, () => ({ path: pkgName, namespace: 'hexhive-shared' }));
      buildApi.onLoad({ filter, namespace: 'hexhive-shared' }, () => {
        if (pkgName === 'react') {
          return {
            loader: 'js',
            contents: `
              const R = ${globalExpr};
              export default R;
              export const {
                useState, useEffect, useMemo, useCallback, useRef, useContext,
                createContext, Fragment, memo, forwardRef, Suspense, lazy
              } = R;
            `,
          };
        }
        if (pkgName === 'react/jsx-runtime') {
          return {
            loader: 'js',
            contents: `
              const J = ${globalExpr};
              export const { jsx, jsxs, Fragment } = J;
            `,
          };
        }
        if (pkgName === '@react-pdf/renderer') {
          return {
            loader: 'js',
            contents: `
              const P = ${globalExpr};
              export const {
                PDFDownloadLink, PDFViewer, usePDF,
                Page, Text, View, Document, StyleSheet, Image, Font
              } = P;
            `,
          };
        }
        if (pkgName === 'lucide-react') {
          return {
            loader: 'js',
            contents: `
              const L = ${globalExpr};
              export const {
                FileText, Download, Plus, Trash2, Settings, Eye, EyeOff,
                Save, Search, History, CheckCircle2, AlertCircle
              } = L;
            `,
          };
        }
        return { loader: 'js', contents: `export default ${globalExpr};` };
      });
    }
  },
};

const targets = [
  { name: 'certificate', entry: 'src/pages/CertificateGenerator.jsx' },
  { name: 'invoice', entry: 'src/pages/InvoiceGenerator.jsx' },
];

for (const target of targets) {
  const outfile = path.join(outDir, `${target.name}.js`);
  await build({
    entryPoints: [path.join(rootDir, target.entry)],
    outfile,
    bundle: true,
    format: 'esm',
    minify: true,
    target: 'es2020',
    jsx: 'automatic',
    plugins: [sharedExternalsPlugin],
    legalComments: 'none',
  });
  const sizeKb = (fs.statSync(outfile).size / 1024).toFixed(1);
  console.log(`Built protected module: backend/protected_modules/${target.name}.js (${sizeKb} KB)`);
}
