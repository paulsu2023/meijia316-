import React, { useRef } from 'react';

interface Props {
  label: string;
  subLabel?: string;
  files: File[];
  onChange: (files: File[]) => void;
  maxFiles?: number;
  accept?: string;
}

const ImageUploader: React.FC<Props> = ({ label, subLabel, files, onChange, maxFiles = 1, accept = "image/*" }) => {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const newFiles = Array.from(e.target.files);
      const combined = [...files, ...newFiles].slice(0, maxFiles);
      onChange(combined);
    }
  };

  const removeFile = (index: number) => {
    const newFiles = [...files];
    newFiles.splice(index, 1);
    onChange(newFiles);
  };

  return (
    <div className="w-full">
      <div className="mb-2 flex justify-between items-end">
        <label className="block text-sm font-medium text-gray-300">{label}</label>
        {subLabel && <span className="text-xs text-gray-500">{subLabel}</span>}
      </div>
      
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {files.map((file, idx) => (
          <div key={idx} className="relative aspect-square rounded-lg overflow-hidden border border-white/10 group">
            <img 
              src={URL.createObjectURL(file)} 
              alt={`upload-${idx}`} 
              className="w-full h-full object-cover"
            />
            <button
              onClick={() => removeFile(idx)}
              className="absolute top-1 right-1 bg-black/60 text-white rounded-full w-6 h-6 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
            >
              &times;
            </button>
          </div>
        ))}
        
        {files.length < maxFiles && (
          <div 
            onClick={() => inputRef.current?.click()}
            className="aspect-square rounded-lg border-2 border-dashed border-white/20 hover:border-purple-400 hover:bg-white/5 transition-all cursor-pointer flex flex-col items-center justify-center text-gray-500 hover:text-purple-300"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 4v16m8-8H4" />
            </svg>
            <span className="text-xs">点击上传</span>
          </div>
        )}
      </div>
      <input 
        type="file" 
        ref={inputRef} 
        className="hidden" 
        accept={accept} 
        multiple={maxFiles > 1}
        onChange={handleFileChange}
      />
    </div>
  );
};

export default ImageUploader;
