import React, { useState, useEffect } from 'react';
import { PDFDownloadLink } from '@react-pdf/renderer';
import CertificatePDF from '../components/CertificatePDF';
import { processCertInput } from '../utils/certCrypto';

const CertificateGenerator = () => {
    // State management
    const [formData, setFormData] = useState({
        name: 'SHANKAR R',
        regNo: '25UIT187',
        college: "Sri Manakula Vinayagar Engineering College, Madagadipet, Puducherry – 605107",
        startDate: '2025-06-05',
        endDate: '2025-07-13',
        topic: 'Cloud-Native Deployment of Full-Stack Applications Using Microsoft Azure',
        issueDate: '2025-07-13',
        certificateId: 'HEX/INT/2025/101', // NEW FIELD DEFAULT
        signatory: 'V. Durai Murugan'
    });

    // --- Code Generator & Verifier (compatible with hexhive.neocities.org) ---
    const [masterKey, setMasterKey] = useState('');
    const [showKey, setShowKey] = useState(false);
    const [cryptoInput, setCryptoInput] = useState('');
    const [cryptoOut, setCryptoOut] = useState({ hash: '', decrypted: '', valid: null });
    const [copiedField, setCopiedField] = useState('');

    useEffect(() => {
        let active = true;
        processCertInput(cryptoInput, masterKey)
            .then((result) => {
                if (active) setCryptoOut(result);
            })
            .catch(() => {
                if (active) setCryptoOut({ hash: '', decrypted: '', valid: false });
            });
        return () => { active = false; };
    }, [cryptoInput, masterKey]);

    const copyText = async (value, field) => {
        if (!value) return;
        try {
            await navigator.clipboard.writeText(value);
            setCopiedField(field);
            setTimeout(() => setCopiedField(''), 1800);
        } catch {
            // clipboard unavailable
        }
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        // Auto-Caps for Name
        if (name === 'name') {
            setFormData({ ...formData, [name]: value.toUpperCase() });
        } else {
            setFormData({ ...formData, [name]: value });
        }
    };

    // Date Formatters
    const formatDateForPDF = (dateString) => {
        if (!dateString) return '';
        const date = new Date(dateString);
        const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
        return `${date.getDate().toString().padStart(2, '0')}-${months[date.getMonth()]}-${date.getFullYear()}`;
    };

    const formatIssueDate = (dateString) => {
        if (!dateString) return '';
        const date = new Date(dateString);
        const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
        const day = date.getDate();
        const getSuffix = (d) => {
            if (d > 3 && d < 21) return 'th';
            switch (d % 10) {
                case 1: return "st";
                case 2: return "nd";
                case 3: return "rd";
                default: return "th";
            }
        };
        return `${day}${getSuffix(day)} ${months[date.getMonth()]} ${date.getFullYear()}`;
    };

    // Data passed to PDF
    const pdfData = {
        ...formData,
        startDate: formatDateForPDF(formData.startDate),
        endDate: formatDateForPDF(formData.endDate),
        issueDate: formatIssueDate(formData.issueDate)
    };

    return (
        <main className="flex-grow pb-20">
            <section className="relative bg-primary text-white py-20 text-center mb-12">
                <div className="absolute inset-0 bg-gradient-to-br from-primary to-primary-light -z-10"></div>
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
                    <h1 className="text-4xl md:text-5xl font-black font-heading mb-4">Internship Certificate</h1>
                    <p className="text-xl text-gray-200 max-w-2xl mx-auto">
                        Generate and download your internship completion certificate.
                    </p>
                </div>
            </section>

            <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 -mt-20 relative z-20">
                <div className="glass-panel p-8 md:p-12 transition-colors duration-300">
                    <h2 className="text-2xl font-bold text-primary dark:text-accent-light border-b-2 border-gray-100 dark:border-gray-700 pb-4 mb-8 transition-colors">
                        Enter Intern Details
                    </h2>

                    <form onSubmit={(e) => e.preventDefault()} className="space-y-6">
                        <fieldset className="space-y-6 border-none p-0 m-0">

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div>
                                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2 transition-colors">Full Name (Auto-Caps)</label>
                                    <input
                                        type="text"
                                        name="name"
                                        value={formData.name}
                                        onChange={handleChange}
                                        placeholder="DHINESH U"
                                        className="w-full px-4 py-3 rounded-lg border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:border-accent focus:ring-4 focus:ring-accent/10 transition-all"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2 transition-colors">Register Number</label>
                                    <input
                                        type="text"
                                        name="regNo"
                                        value={formData.regNo}
                                        onChange={handleChange}
                                        className="w-full px-4 py-3 rounded-lg border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:border-accent focus:ring-4 focus:ring-accent/10 transition-all"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2 transition-colors">College Name</label>
                                <input
                                    type="text"
                                    name="college"
                                    value={formData.college}
                                    onChange={handleChange}
                                    className="w-full px-4 py-3 rounded-lg border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:border-accent focus:ring-4 focus:ring-accent/10 transition-all"
                                />
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div>
                                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2 transition-colors">Start Date</label>
                                    <input
                                        type="date"
                                        name="startDate"
                                        value={formData.startDate}
                                        onChange={handleChange}
                                        className="w-full px-4 py-3 rounded-lg border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:border-accent focus:ring-4 focus:ring-accent/10 transition-all appearance-none"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2 transition-colors">End Date</label>
                                    <input
                                        type="date"
                                        name="endDate"
                                        value={formData.endDate}
                                        onChange={handleChange}
                                        className="w-full px-4 py-3 rounded-lg border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:border-accent focus:ring-4 focus:ring-accent/10 transition-all appearance-none"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2 transition-colors">Internship Topic</label>
                                <textarea
                                    name="topic"
                                    rows="2"
                                    value={formData.topic}
                                    onChange={handleChange}
                                    className="w-full px-4 py-3 rounded-lg border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:border-accent focus:ring-4 focus:ring-accent/10 transition-all resize-y"
                                />
                            </div>

                            {/* ROW: Date and Certificate ID */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div>
                                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2 transition-colors">Date of Issue</label>
                                    <input
                                        type="date"
                                        name="issueDate"
                                        value={formData.issueDate}
                                        onChange={handleChange}
                                        className="w-full px-4 py-3 rounded-lg border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:border-accent focus:ring-4 focus:ring-accent/10 transition-all appearance-none"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2 transition-colors">Certificate ID</label>
                                    <input
                                        type="text"
                                        name="certificateId"
                                        value={formData.certificateId}
                                        onChange={handleChange}
                                        className="w-full px-4 py-3 rounded-lg border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:border-accent focus:ring-4 focus:ring-accent/10 transition-all"
                                    />
                                </div>
                            </div>

                            {/* ROW: Signatory */}
                            <div>
                                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2 transition-colors">Signatory (Tech Lead)</label>
                                <div className="relative">
                                    <select
                                        name="signatory"
                                        value={formData.signatory}
                                        onChange={handleChange}
                                        className="w-full px-4 py-3 rounded-lg border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:border-accent focus:ring-4 focus:ring-accent/10 transition-all appearance-none cursor-pointer"
                                    >
                                        <option value="V. Durai Murugan">V. Durai Murugan</option>
                                        <option value="R. Devanath">R. Devanath</option>
                                    </select>
                                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-4 text-gray-700 dark:text-gray-300">
                                        <svg className="fill-current h-4 w-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z" /></svg>
                                    </div>
                                </div>
                            </div>

                        </fieldset>

                        <div className="pt-4 text-center">
                            <PDFDownloadLink
                                document={<CertificatePDF data={pdfData} />}
                                fileName={`Certificate_${formData.name.replace(/\s+/g, '_')}.pdf`}
                                className="w-full inline-flex justify-center items-center px-6 py-4 border border-transparent text-lg font-bold rounded-lg text-white bg-accent hover:bg-accent-light transition-all shadow-lg hover:shadow-xl transform hover:-translate-y-1"
                            >
                                {({ loading }) =>
                                    loading ? 'Generating PDF...' : 'Download Certificate'
                                }
                            </PDFDownloadLink>
                        </div>
                    </form>
                </div>

                {/* Certificate Code Generator & Verifier (Base62 AES-CTR) */}
                <div className="mt-10 bg-white/90 dark:bg-gray-800/90 backdrop-blur-md rounded-2xl shadow-xl border border-gray-200 dark:border-gray-700 overflow-hidden transition-colors duration-300">
                    <div className="px-6 py-4 bg-primary dark:bg-gray-900 border-b border-gray-200/20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div>
                            <h2 className="text-xl font-bold font-heading text-white">
                                Certificate Code Generator &amp; Verifier
                            </h2>
                            <p className="text-xs text-gray-200/80 mt-0.5">
                                Compatible with your existing Base62 + AES-CTR codes
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setCryptoInput(formData.certificateId || '')}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-accent text-white hover:bg-accent-light transition self-start sm:self-auto"
                        >
                            Use Certificate ID
                        </button>
                    </div>

                    <div className="p-6 md:p-8 space-y-5">
                        {/* Master Key */}
                        <div>
                            <div className="flex items-center justify-between mb-2">
                                <label htmlFor="certMasterKey" className="block text-sm font-bold text-gray-700 dark:text-gray-300">
                                    Master Key
                                </label>
                                <button
                                    type="button"
                                    onClick={() => setShowKey((v) => !v)}
                                    className="text-xs font-semibold text-accent hover:underline"
                                >
                                    {showKey ? 'Hide' : 'Show'}
                                </button>
                            </div>
                            <input
                                id="certMasterKey"
                                type={showKey ? 'text' : 'password'}
                                value={masterKey}
                                onChange={(e) => setMasterKey(e.target.value)}
                                placeholder="Enter master key to generate or verify codes"
                                autoComplete="off"
                                className="w-full px-4 py-3 rounded-lg border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:border-accent focus:ring-4 focus:ring-accent/10 transition-all"
                            />
                        </div>

                        {/* Input Data / Code */}
                        <div>
                            <label htmlFor="certCryptoInput" className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">
                                Input Data or Verification Code
                            </label>
                            <input
                                id="certCryptoInput"
                                type="text"
                                value={cryptoInput}
                                onChange={(e) => setCryptoInput(e.target.value)}
                                placeholder="Enter Certificate ID / text to encode, or paste Base62 code to verify"
                                className="w-full px-4 py-3 rounded-lg border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white font-mono text-sm focus:outline-none focus:border-accent focus:ring-4 focus:ring-accent/10 transition-all"
                            />
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
                            {/* Box 3: Generated Code */}
                            <div>
                                <div className="flex items-center justify-between mb-2">
                                    <label htmlFor="certOutputHash" className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                                        Generated Code (Base62)
                                    </label>
                                    <div className="flex items-center gap-2">
                                        {cryptoOut.hash && (
                                            <>
                                                <button
                                                    type="button"
                                                    onClick={() => copyText(cryptoOut.hash, 'hash')}
                                                    className="text-xs font-semibold text-accent hover:underline"
                                                >
                                                    {copiedField === 'hash' ? 'Copied!' : 'Copy'}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setFormData((prev) => ({ ...prev, certificateId: cryptoOut.hash }))}
                                                    className="text-xs font-semibold text-primary dark:text-accent-light hover:underline"
                                                >
                                                    Apply to PDF
                                                </button>
                                            </>
                                        )}
                                    </div>
                                </div>
                                <input
                                    id="certOutputHash"
                                    type="text"
                                    readOnly
                                    value={cryptoOut.hash}
                                    placeholder="Encoded code appears here"
                                    className="w-full px-4 py-3 rounded-lg border-2 border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-900/60 text-gray-900 dark:text-white font-mono text-sm"
                                />
                            </div>

                            {/* Box 4: Verified / Decrypted */}
                            <div>
                                <div className="flex items-center justify-between mb-2">
                                    <label htmlFor="certOutputDec" className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                                        Verified / Decrypted Output
                                    </label>
                                    {cryptoOut.valid === true && (
                                        <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                                            VALID
                                        </span>
                                    )}
                                </div>
                                <input
                                    id="certOutputDec"
                                    type="text"
                                    readOnly
                                    value={
                                        cryptoOut.valid === null
                                            ? ''
                                            : cryptoOut.valid
                                                ? cryptoOut.decrypted
                                                : '⛔ LOCKED / INVALID'
                                    }
                                    placeholder="Decoded result appears here"
                                    className={`w-full px-4 py-3 rounded-lg border-2 bg-gray-50 dark:bg-gray-900/60 font-mono text-sm font-semibold ${
                                        cryptoOut.valid === true
                                            ? 'border-emerald-400 text-emerald-700 dark:text-emerald-400'
                                            : cryptoOut.valid === false
                                                ? 'border-red-400 text-red-600 dark:text-red-400'
                                                : 'border-gray-200 dark:border-gray-600 text-gray-900 dark:text-white'
                                    }`}
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </section>
        </main>
    );
};

// Styles


export default CertificateGenerator;