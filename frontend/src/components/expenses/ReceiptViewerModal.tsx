"use client";

import React, { useState } from "react";
import { ExternalLink, ZoomIn, ZoomOut, RotateCcw } from "lucide-react";
import { Modal, Button } from "@/components/ui/primitives";
import { formatBytes, formatDateTime } from "@/lib/format";
import type { ReceiptFile } from "@/lib/types";

export function ReceiptViewerModal({
  open,
  onClose,
  receipts,
  expenseRef,
  expenseCategory,
}: {
  open: boolean;
  onClose: () => void;
  receipts: ReceiptFile[];
  expenseRef?: string;
  expenseCategory?: string;
}) {
  const [zoom, setZoom] = useState(1);
  const [activeIdx, setActiveIdx] = useState(0);

  const current = receipts[activeIdx] || receipts[0];

  const handleClose = () => {
    setZoom(1);
    setActiveIdx(0);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={expenseRef ? `Receipt — ${expenseRef}` : "Expense Receipt"}
      description={expenseCategory ? `Category: ${expenseCategory}` : undefined}
      size="xl"
    >
      {!current ? (
        <p className="text-sm text-gray-500 py-8 text-center">No receipt image attached.</p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#f6f8f7] px-3.5 py-2 border border-[#e1e8e4]">
            <div className="text-xs text-gray-600 min-w-0">
              <p className="font-medium text-gray-900 truncate">{current.original_filename}</p>
              <p>
                {formatBytes(current.size_bytes)} &middot; Uploaded {formatDateTime(current.uploaded_at)}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                aria-label="Zoom out"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </Button>
              <span className="text-xs font-medium text-gray-700 w-12 text-center tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                aria-label="Zoom in"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setZoom(1)}
                aria-label="Reset zoom"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </Button>
              <a
                href={current.image_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#d3ded8] bg-white px-3 text-xs font-medium text-[#0f5132] hover:bg-[#eef6f1]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Original
              </a>
            </div>
          </div>

          <div className="overflow-auto rounded-xl border border-[#e1e8e4] bg-[#f4f6f5] p-4 max-h-[60vh] flex items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={current.image_url}
              alt={current.original_filename}
              style={{ transform: `scale(${zoom})`, transformOrigin: "center top" }}
              className="max-w-full h-auto rounded-lg shadow-sm transition-transform duration-150"
            />
          </div>

          {receipts.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {receipts.map((r, i) => (
                <button
                  key={r.id}
                  onClick={() => {
                    setActiveIdx(i);
                    setZoom(1);
                  }}
                  className={`h-16 w-16 shrink-0 rounded-lg overflow-hidden border-2 ${
                    i === activeIdx ? "border-[#0f5132]" : "border-transparent opacity-70 hover:opacity-100"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={r.image_url} alt={r.original_filename} className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
