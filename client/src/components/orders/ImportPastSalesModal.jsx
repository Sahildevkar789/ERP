import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import {
  downloadPastSalesTemplate,
  importPastSalesCsv,
} from '@/services/orderService';
import { getApiErrorMessage } from '@/services/api';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { Alert } from '@/components/common/Alert';

export function ImportPastSalesModal({ open, onClose, onImported }) {
  const queryClient = useQueryClient();
  const fileRef = useRef(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [resultSummary, setResultSummary] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const importMutation = useMutation({
    mutationFn: (file) => importPastSalesCsv(file),
    onSuccess: (summary) => {
      setResultSummary(summary);
      setErrorMsg('');
      setSelectedFile(null);
      if (fileRef.current) fileRef.current.value = '';
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
      queryClient.invalidateQueries({ queryKey: ['growth-overview'] });
      queryClient.invalidateQueries({ queryKey: ['growth-sales-trends'] });
      queryClient.invalidateQueries({ queryKey: ['growth-seasonal'] });
      if (onImported) onImported(summary);
    },
    onError: (err) => {
      setErrorMsg(getApiErrorMessage(err, 'Failed to import historical sales CSV'));
    },
  });

  const handleDownloadTemplate = async () => {
    try {
      const blob = await downloadPastSalesTemplate();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'retailflow-past-sales-template.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err, 'Failed to download template'));
    }
  };

  const handleUpload = (e) => {
    e.preventDefault();
    if (!selectedFile) {
      setErrorMsg('Please choose a .csv file first.');
      return;
    }
    setErrorMsg('');
    setResultSummary(null);
    importMutation.mutate(selectedFile);
  };

  const handleClose = () => {
    setErrorMsg('');
    setResultSummary(null);
    setSelectedFile(null);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Import Past Sales History (CSV)"
      description="Bulk upload historical sales orders for Reports, Growth Intelligence, and AI Forecasts without deducting current shelf inventory."
    >
      <form onSubmit={handleUpload} className="space-y-4 text-sm">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 space-y-1">
          <p className="font-semibold text-slate-800">
            Supported CSV Columns (up to 2,500 rows per upload):
          </p>
          <p>
            <code>orderDate</code> (YYYY-MM-DD), <code>sku</code> /{' '}
            <code>productName</code>, <code>quantity</code>,{' '}
            <code>unitPrice</code> (major units e.g. 6800), plus optional{' '}
            <code>orderNumber</code>, <code>category</code>,{' '}
            <code>taxRatePercent</code>, <code>channel</code>,{' '}
            <code>paymentMethod</code>, <code>customerName</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleDownloadTemplate}
          >
            <Download className="h-4 w-4" />
            Download CSV Template
          </Button>
        </div>

        <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center transition hover:border-blue-400">
          <FileSpreadsheet className="h-7 w-7 text-blue-600" />
          <span className="mt-2 text-xs font-semibold text-slate-700">
            {selectedFile ? selectedFile.name : 'Choose a .csv file to import'}
          </span>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
          />
        </label>

        {errorMsg && (
          <Alert variant="error" title="Import Error">
            {errorMsg}
          </Alert>
        )}

        {resultSummary && (
          <Alert
            variant={resultSummary.errorCount > 0 ? 'warning' : 'success'}
            title="Past Sales Import Summary"
          >
            <div className="space-y-1 text-xs">
              <p>
                Imported <strong>{resultSummary.importedOrdersCount}</strong>{' '}
                orders ({resultSummary.importedRowsCount} line rows). Auto-created{' '}
                <strong>{resultSummary.createdProductsCount}</strong> new catalog
                product(s).
              </p>
              {resultSummary.errors?.length > 0 && (
                <ul className="list-disc pl-4 text-amber-800">
                  {resultSummary.errors.slice(0, 5).map((err, i) => (
                    <li key={i}>
                      {err.row ? `Row ${err.row}: ` : ''}
                      {err.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Alert>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={handleClose}>
            Close
          </Button>
          <Button
            type="submit"
            disabled={!selectedFile || importMutation.isPending}
          >
            <Upload className="h-4 w-4" />
            {importMutation.isPending ? 'Importing...' : 'Upload & Import CSV'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
