
import React, { useState, useEffect } from 'react';
import { NailAnalysis, NailItem } from '../types';

interface Props {
  analysis: NailAnalysis; // Product Analysis
  modelAnalysis: NailAnalysis | null; // Model Analysis (Optional)
  productImages: File[];
  modelImage: File | null;
  onConfirm: (productAnalysis: NailAnalysis, modelAnalysis: NailAnalysis | null) => void;
  onRetry: () => void;
  onReanalyzeModel: () => Promise<void>;
  onReanalyzeProduct: () => Promise<void>;
}

const AnalysisView: React.FC<Props> = ({ 
    analysis, 
    modelAnalysis, 
    productImages, 
    modelImage, 
    onConfirm, 
    onRetry,
    onReanalyzeModel,
    onReanalyzeProduct
}) => {
  // State for Product Analysis
  const [editedProductNails, setEditedProductNails] = useState<NailItem[]>(analysis.nails);
  // State for Model Analysis
  const [editedModelNails, setEditedModelNails] = useState<NailItem[]>(modelAnalysis?.nails || []);

  // Default to model tab if model analysis exists, so user sees the fingers immediately
  const [activeTab, setActiveTab] = useState<'product' | 'model'>(modelAnalysis ? 'model' : 'product');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  
  // Local loading states for re-analysis
  const [isRetryingModel, setIsRetryingModel] = useState(false);
  const [isRetryingProduct, setIsRetryingProduct] = useState(false);
  
  // Image URLs for display
  const [productImageUrl, setProductImageUrl] = useState<string>('');
  const [modelImageUrl, setModelImageUrl] = useState<string>('');

  // Initialize display images
  useEffect(() => {
    if (productImages.length > 0) {
      const url = URL.createObjectURL(productImages[0]);
      setProductImageUrl(url);
      return () => URL.revokeObjectURL(url);
    }
  }, [productImages]);

  useEffect(() => {
    if (modelImage) {
      const url = URL.createObjectURL(modelImage);
      setModelImageUrl(url);
      return () => URL.revokeObjectURL(url);
    }
  }, [modelImage]);

  // Sync internal state if props change (retry scenarios)
  useEffect(() => {
      setEditedProductNails(analysis.nails);
      setEditedModelNails(modelAnalysis?.nails || []);
      // If model analysis arrives later or changes, switch to it to show results
      if (modelAnalysis) setActiveTab('model');
  }, [analysis, modelAnalysis]);


  const handleAssignmentChange = (id: string, field: 'hand' | 'finger', value: string, isModel: boolean) => {
    if (isModel) {
        setEditedModelNails(prev => prev.map(nail => 
            nail.id === id ? { ...nail, [field]: value } : nail
        ));
    } else {
        setEditedProductNails(prev => prev.map(nail => 
            nail.id === id ? { ...nail, [field]: value } : nail
        ));
    }
  };

  const handleConfirm = () => {
    onConfirm(
      { ...analysis, nails: editedProductNails },
      modelAnalysis ? { ...modelAnalysis, nails: editedModelNails } : null
    );
  };

  const handleModelRetryClick = async () => {
      setIsRetryingModel(true);
      await onReanalyzeModel();
      setIsRetryingModel(false);
  };

  const handleProductRetryClick = async () => {
      setIsRetryingProduct(true);
      await onReanalyzeProduct();
      setIsRetryingProduct(false);
  };

  const isModelMode = activeTab === 'model';
  const currentNails = isModelMode ? editedModelNails : editedProductNails;
  const currentImageUrl = isModelMode ? modelImageUrl : productImageUrl;
  const selectedNail = currentNails.find(n => n.id === selectedId);
  const isCurrentLoading = isModelMode ? isRetryingModel : isRetryingProduct;

  return (
    <div className="bg-white/5 border border-white/10 rounded-2xl p-6 backdrop-blur-md animate-fade-in flex flex-col h-full">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-2xl font-light text-white flex items-center gap-3">
          <span className="text-purple-400">✦</span> 智能识别与修正
        </h2>
        
        {/* TAB SWITCHER */}
        {modelAnalysis && (
            <div className="bg-black/40 p-1 rounded-lg flex gap-1">
                <button
                    onClick={() => { setActiveTab('product'); setSelectedId(null); }}
                    className={`px-4 py-1.5 rounded-md text-sm transition-all ${activeTab === 'product' ? 'bg-purple-600 text-white shadow' : 'text-gray-400 hover:text-white'}`}
                >
                    产品素材 ({editedProductNails.length})
                </button>
                <button
                    onClick={() => { setActiveTab('model'); setSelectedId(null); }}
                    className={`px-4 py-1.5 rounded-md text-sm transition-all ${activeTab === 'model' ? 'bg-blue-600 text-white shadow' : 'text-gray-400 hover:text-white'}`}
                >
                    模特手指 ({editedModelNails.length})
                </button>
            </div>
        )}
      </div>

      <div className="flex flex-col lg:flex-row gap-8 flex-grow">
        
        {/* LEFT: Image Canvas */}
        <div className="flex-1 relative bg-black/40 rounded-xl overflow-hidden border border-white/10 group select-none min-h-[400px] flex items-center justify-center">
            {isCurrentLoading && (
                <div className="absolute inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center">
                    <div className="flex flex-col items-center">
                        <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-3"></div>
                        <span className="text-white text-sm font-medium">正在重新使用最佳模型检测...</span>
                    </div>
                </div>
            )}

            {currentImageUrl && (
              <div className="relative inline-block max-w-full max-h-[600px]">
                <img 
                  src={currentImageUrl} 
                  alt="Analysis Target" 
                  className="max-w-full max-h-[600px] object-contain block"
                />
                
                {/* Overlay Markers */}
                {!isCurrentLoading && currentNails.map((nail, idx) => {
                  const [ymin, xmin, ymax, xmax] = nail.box_2d;
                  // Convert 1000-scale to percentage
                  const top = (ymin / 1000) * 100;
                  const left = (xmin / 1000) * 100;
                  const width = ((xmax - xmin) / 1000) * 100;
                  const height = ((ymax - ymin) / 1000) * 100;

                  const isSelected = selectedId === nail.id;

                  // Color theme based on mode
                  const borderClass = isModelMode 
                    ? (isSelected ? 'border-blue-400 bg-blue-500/20' : 'border-blue-300/30 hover:border-blue-300/60 hover:bg-blue-500/10')
                    : (isSelected ? 'border-purple-400 bg-purple-500/20' : 'border-white/30 hover:border-white/60 hover:bg-white/10');
                  
                  const badgeClass = isModelMode
                    ? (isSelected ? 'bg-blue-600 text-white border-blue-400' : 'bg-black/60 text-blue-200 border-blue-500/30')
                    : (isSelected ? 'bg-purple-600 text-white border-purple-400' : 'bg-black/60 text-gray-300 border-white/20');

                  return (
                    <div
                      key={nail.id || idx}
                      onClick={(e) => { e.stopPropagation(); setSelectedId(nail.id); }}
                      className={`absolute cursor-pointer transition-all duration-200 border-2 rounded-lg flex items-center justify-center z-10
                        ${borderClass} ${isSelected ? 'z-20 shadow-[0_0_15px_rgba(0,0,0,0.5)]' : ''}
                      `}
                      style={{
                        top: `${top}%`,
                        left: `${left}%`,
                        width: `${width}%`,
                        height: `${height}%`,
                      }}
                    >
                      {/* Floating Badge */}
                      <div className={`absolute -top-3 left-1/2 transform -translate-x-1/2 px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap shadow-sm border backdrop-blur-sm ${badgeClass}`}>
                         {isModelMode ? '手指' : '甲片'} #{idx + 1}
                      </div>
                      
                      {/* Tooltip on hover if not selected */}
                      {!isSelected && (
                         <div className="opacity-0 group-hover:opacity-100 absolute bottom-full mb-2 left-1/2 transform -translate-x-1/2 bg-black/80 text-white text-xs p-2 rounded pointer-events-none whitespace-nowrap z-50">
                           {translateHand(nail.hand)} {translateFinger(nail.finger)}
                         </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            
            <div className="absolute bottom-4 left-4 bg-black/60 backdrop-blur px-3 py-1.5 rounded-lg text-xs text-gray-300 pointer-events-none border border-white/10">
               {isModelMode ? '点击方框修改模特手指位置定义' : '点击方框修改产品甲片归属'}
            </div>
        </div>

        {/* RIGHT: Editor Controls */}
        <div className="w-full lg:w-80 flex flex-col gap-4">
           
           <div className="bg-white/5 border border-white/10 rounded-xl p-4 flex-grow overflow-y-auto max-h-[500px]">
              <div className="flex justify-between items-center mb-4">
                  <h3 className="text-sm font-medium text-gray-300 uppercase tracking-wider">
                      {isModelMode ? '模特手指属性' : '产品甲片属性'} 
                      <span className="ml-2 opacity-50">{selectedId ? `#${currentNails.findIndex(n => n.id === selectedId) + 1}` : ''}</span>
                  </h3>
                  {/* RE-DETECT BUTTON */}
                  <button 
                    onClick={isModelMode ? handleModelRetryClick : handleProductRetryClick}
                    disabled={isCurrentLoading}
                    className="text-xs text-purple-400 hover:text-white border border-purple-500/30 hover:bg-purple-500/20 px-2 py-1 rounded transition-colors flex items-center gap-1"
                    title="重新使用 Gemini 3.0 Pro 分析当前图片"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" className={`h-3 w-3 ${isCurrentLoading ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                    </svg>
                    重新识别
                  </button>
              </div>
              
              {selectedNail ? (
                <div className="space-y-5 animate-fade-in">
                  
                   {/* Visual Preview of selection */}
                   <div className={`p-3 border rounded-lg ${isModelMode ? 'bg-blue-500/10 border-blue-500/20' : 'bg-purple-500/10 border-purple-500/20'}`}>
                      <p className={`text-xs mb-1 ${isModelMode ? 'text-blue-300' : 'text-purple-300'}`}>
                          {isModelMode ? '动作/姿态描述' : '视觉特征'}
                      </p>
                      <p className="text-sm text-gray-300 line-clamp-3">{selectedNail.description || '无描述'}</p>
                   </div>

                   <div className="space-y-1">
                     <label className="text-xs text-gray-500">归属手部</label>
                     <div className="flex gap-2">
                       {['left', 'right'].map((hand) => (
                         <button
                           key={hand}
                           onClick={() => handleAssignmentChange(selectedNail.id, 'hand', hand, isModelMode)}
                           className={`flex-1 py-2 text-sm rounded-lg border transition-colors ${selectedNail.hand === hand ? (isModelMode ? 'bg-blue-600 border-blue-500' : 'bg-purple-600 border-purple-500') + ' text-white shadow-lg' : 'bg-black/20 border-white/10 text-gray-400 hover:bg-white/5'}`}
                         >
                           {hand === 'left' ? '左手' : '右手'}
                         </button>
                       ))}
                     </div>
                   </div>

                   <div className="space-y-1">
                     <label className="text-xs text-gray-500">归属手指</label>
                     <div className="grid grid-cols-2 gap-2">
                       {['thumb', 'index', 'middle', 'ring', 'pinky'].map((finger) => (
                         <button
                           key={finger}
                           onClick={() => handleAssignmentChange(selectedNail.id, 'finger', finger, isModelMode)}
                           className={`py-2 text-sm rounded-lg border transition-colors text-left px-3 ${selectedNail.finger === finger ? (isModelMode ? 'bg-blue-600 border-blue-500' : 'bg-purple-600 border-purple-500') + ' text-white' : 'bg-black/20 border-white/10 text-gray-400 hover:bg-white/5'}`}
                         >
                           {translateFinger(finger)}
                         </button>
                       ))}
                     </div>
                   </div>
                </div>
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-gray-500 text-sm p-4 text-center opacity-50">
                   <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                     <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M15 15l-2 5L9 9l11 4-5 2zm0 0l5 5M7.188 2.239l.777 2.897M5.136 7.965l-2.898-.777M13.95 4.05l-2.122 2.122m-5.657 5.656l-2.12 2.122" />
                   </svg>
                   <p>点击左侧选框<br/>修改位置定义</p>
                   {isModelMode && currentNails.length === 0 && (
                      <div className="mt-4 flex flex-col items-center gap-2">
                        <p className="text-yellow-500 text-xs max-w-[150px]">
                            未检测到手指。
                        </p>
                        <button 
                            onClick={handleModelRetryClick}
                            disabled={isCurrentLoading}
                            className="bg-white/10 hover:bg-white/20 text-white text-xs px-3 py-1.5 rounded transition-colors"
                        >
                            尝试重新识别
                        </button>
                      </div>
                   )}
                </div>
              )}
           </div>

           <div className="flex flex-col gap-3 mt-auto pt-4 border-t border-white/10">
              <button 
                onClick={handleConfirm}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 text-white font-bold hover:shadow-lg hover:shadow-purple-500/20 transition-all transform hover:-translate-y-0.5 flex items-center justify-center gap-2"
              >
                <span>确认匹配并生成</span>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M14 5l7 7m0 0l-7 7m7-7H3"></path></svg>
              </button>
              
              <button 
                onClick={onRetry}
                className="w-full py-2.5 rounded-xl border border-white/10 text-gray-400 hover:bg-white/5 hover:text-white transition-colors text-sm"
              >
                全部重置 (重新上传)
              </button>
           </div>

        </div>
      </div>
    </div>
  );
};

function translateFinger(finger: string): string {
  const map: Record<string, string> = {
    'thumb': '拇指',
    'index': '食指',
    'middle': '中指',
    'ring': '无名指',
    'pinky': '小指'
  };
  return map[finger.toLowerCase()] || finger;
}

function translateHand(hand: string): string {
  const map: Record<string, string> = {
    'left': '左手',
    'right': '右手',
    'unknown': '未定',
    'both': '双手'
  };
  return map[hand.toLowerCase()] || '';
}

export default AnalysisView;
