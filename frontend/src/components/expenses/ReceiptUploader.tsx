"use client";

import React, { useRef, useState } from "react";
import { Camera, ImagePlus, Trash2, RefreshCw, CheckCircle2, AlertCircle } from "lucide-react";
import { uploadWithProgress } from "@/lib/api";
import { formatBytes } from "@/lib/format";
import type { ReceiptUploadResult } from "@/lib/types";
import { Button } from "@/components/ui/primitives";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export function ReceiptUploader({
  uploadedReceipt,
  onUploaded,
  onRemoved,
  onUploadingChange,
  disabled = false,
}: {
  uploadedReceipt: ReceiptUploadResult | null;
  onUploaded: (rec: ReceiptUploadResult) => void;
  onRemoved: () => void;
  onUploadingChange?: (uploading: boolean) => void;
  disabled?: boolean;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [selectedSize, setSelectedSize] = useState<number>(0);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (file: File | null) => {
    if (!file) return;
    setError(null);

    if (!ALLOWED_TYPES.has(file.type.toLowerCase())) {
      setError("Unsupported format. Please select a JPG, JPEG, PNG, or WEBP image.");
      return;
    }
    if (file.size > MAX_SIZE_BYTES) {
      setError("Image is too large. Maximum allowed size is 5 MB.");
      return;
    }

    // Show immediate preview
    const previewUrl = URL.createObjectURL(file);
    if (localPreview) URL.revokeObjectURL(localPreview);
    setLocalPreview(previewUrl);
    setSelectedName(file.name);
    setSelectedSize(file.size);
    setUploading(true);
    onUploadingChange?.(true);
    setProgress(0);

    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await uploadWithProgress<ReceiptUploadResult>(
        "/expenses/receipts/upload",
        fd,
        (pct) => setProgress(pct)
      );
      onUploaded(res);
      setProgress(100);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to upload receipt image.";
      setError(msg);
      if (localPreview) URL.revokeObjectURL(localPreview);
      setLocalPreview(null);
      setSelectedName(null);
      setSelectedSize(0);
      onRemoved();
    } finally {
      setUploading(false);
      onUploadingChange?.(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    }
  };

  const handleRemove = () => {
    if (localPreview) URL.revokeObjectURL(localPreview);
    setLocalPreview(null);
    setSelectedName(null);
    setSelectedSize(0);
    setProgress(0);
    setError(null);
    onRemoved();
  };

  const previewSrc = uploadedReceipt?.preview_url || localPreview;
  const displayName = uploadedReceipt?.original_filename || selectedName;
  const displaySize = uploadedReceipt?.size_bytes || selectedSize;

  return (
    <div className="space-y-2.5">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp"
        className="hidden"
        disabled={disabled || uploading}
        onChange={(e) => handleFile(e.target.files?.[0] || null)}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp"
        capture="environment"
        className="hidden"
        disabled={disabled || uploading}
        onChange={(e) => handleFile(e.target.files?.[0] || null)}
      />

      {!previewSrc ? (
        <div className="rounded-xl border-2 border-dashed border-[#c9d8cf] bg-[#f8fbf9] p-5 text-center transition-colors hover:border-[#0f5132]/50">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#eef6f1] text-[#0f5132] mb-2.5">
            <ImagePlus className="h-5 w-5" />
          </div>
          <p className="text-sm font-medium text-gray-800">
            Upload Receipt / Bill Image
          </p>
          <p className="text-xs text-gray-500 mt-1">
            JPG, JPEG, PNG, or WEBP &middot; Max 5 MB &middot; Optional
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={disabled || uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <ImagePlus className="h-4 w-4" />
              Choose File
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || uploading}
              onClick={() => cameraInputRef.current?.click()}
            >
              <Camera className="h-4 w-4" />
              Take Photo
            </Button>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-[#d3ded8] bg-white p-3.5">
          <div className="flex flex-col sm:flex-row gap-3.5 items-start sm:items-center">
            <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-lg border border-[#e1e8e4] bg-gray-50">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewSrc}
                alt="Receipt preview"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="flex-1 min-w-0 w-full">
              <div className="flex items-center gap-1.5">
                {uploading ? (
                  <span className="text-xs font-medium text-[#0f5132]">
                    Uploading securely... {progress}%
                  </span>
                ) : uploadedReceipt ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Uploaded &amp; ready to attach
                  </span>
                ) : null}
              </div>
              <p className="text-sm font-medium text-gray-900 truncate mt-0.5">
                {displayName}
              </p>
              <p className="text-xs text-gray-500">{formatBytes(displaySize)}</p>

              {uploading && (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                  <div
                    className="h-full rounded-full bg-[#0f5132] transition-all duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              )}

              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled || uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Replace
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={disabled || uploading}
                  onClick={handleRemove}
                  className="text-red-600 hover:bg-red-50 hover:text-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
