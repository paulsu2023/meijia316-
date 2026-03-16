
import React, { useRef, useState, useEffect } from 'react';
import { detectNailsInBase64 } from '../services/geminiService';
import { NailItem, NailAnalysis, ReplacementRequest, ApiConfig } from '../types';

interface Props {
  imageUrl: string;
  sourceAnalysis: NailAnalysis | null; // Pass source analysis to access original crops
  apiConfig: ApiConfig;
  analysisModel: string;
  onSave: (editedFile: File, prompt: string, replacements: ReplacementRequest[]) => void;
  onCancel: () => void;
}

const ImageEditor: React.FC<Props> = ({ imageUrl, sourceAnalysis, apiConfig, analysisModel, onSave, onCancel }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  
  // Tools
  const [tool, setTool] = useState<'smart' | 'brush' | 'text' | 'manual_rect'>('smart');
  const [color, setColor] = useState('#ff0055');
  const [lineWidth, setLineWidth] = useState(5);
  const [textInput, setTextInput] = useState('');
  const [editPrompt, setEditPrompt] = useState('');
  const [showLabels, setShowLabels] = useState(true);

  // Drawing State
  const [isDrawing, setIsDrawing] = useState(false);
  
  // Manual Rect State
  const [dragStart, setDragStart] = useState<{x: number, y: number} | null>(null);
  const [currentDragRect, setCurrentDragRect] = useState<[number, number, number, number] | null>(null); // [ymin, xmin, ymax, xmax]

  // Smart Detection State
  const [detections, setDetections] = useState<NailItem[]>([]);
  const [isDetecting, setIsDetecting] = useState(false);
  const [hoveredDetectionId, setHoveredDetectionId] = useState<string | null>(null);
  const [selectedDetectionId, setSelectedDetectionId] = useState<string | null>(null);

  // Replacements
  const [replacements, setReplacements] = useState<ReplacementRequest[]>([]);

  // Load image onto canvas & Run detection
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx && imageUrl) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = imageUrl;
      img.onload = () => {
        canvas.width = img.width;
        canvas.height = img.height;
        ctx.drawImage(img, 0, 0);

        // Run smart detection
        runSmartDetection(imageUrl);
      };
    }
  }, [imageUrl]);

  const runSmartDetection = async (base64Data: string) => {
    setIsDetecting(true);
    try {
       const results = await detectNailsInBase64(base64Data, apiConfig, analysisModel);
       setDetections(results);
    } catch (e) {
       console.error("Smart detection failed", e);
    } finally {
       setIsDetecting(false);
    }
  };

  // --- Interaction Handlers ---

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    // Calculate canvas coordinates
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;

    if (tool === 'brush') {
      startDrawing(x, y);
    } else if (tool === 'text') {
      addText(x, y);
    } else if (tool === 'manual_rect') {
      setDragStart({ x, y });
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;

    if (tool === 'brush') {
      draw(x, y);
    } else if (tool === 'manual_rect' && dragStart) {
      // Update temporary rect for visualization
      const ymin = Math.min(dragStart.y, y);
      const ymax = Math.max(dragStart.y, y);
      const xmin = Math.min(dragStart.x, x);
      const xmax = Math.max(dragStart.x, x);
      // Normalize to 0-1000 for consistency with data model
      const normYmin = (ymin / canvas.height) * 1000;
      const normXmin = (xmin / canvas.width) * 1000;
      const normYmax = (ymax / canvas.height) * 1000;
      const normXmax = (xmax / canvas.width) * 1000;
      setCurrentDragRect([normYmin, normXmin, normYmax, normXmax]);
    }
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (tool === 'brush') {
      stopDrawing();
    } else if (tool === 'manual_rect' && dragStart && currentDragRect) {
      // Finalize the manual rect
      const newId = `manual-${Date.now()}`;
      const newDetection: NailItem = {
        id: newId,
        box_2d: currentDragRect,
        hand: 'unknown',
        finger: 'unknown',
        description: 'Manual selection'
      };
      
      setDetections(prev => [...prev, newDetection]);
      setDragStart(null);
      setCurrentDragRect(null);
      
      // Auto-select the new box for editing
      setTool('smart'); // Switch back to smart mode to edit properties
      setSelectedDetectionId(newId);
    } else {
       setDragStart(null);
       setCurrentDragRect(null);
    }
  };

  const handleMouseLeave = () => {
    stopDrawing();
    setDragStart(null);
    setCurrentDragRect(null);
  };

  // --- Drawing Logic ---

  const startDrawing = (x: number, y: number) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
  };

  const draw = (x: number, y: number) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    ctx.lineTo(x, y);
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth * (canvas.width / canvas.offsetWidth); // Adjust for scale roughly
    ctx.lineCap = 'round';
    ctx.stroke();
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  const addText = (x: number, y: number) => {
    if (!textInput) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    // Use a reasonable font size scaled to image
    const fontSize = lineWidth * 5 * (canvas.width / 1000); 
    ctx.font = `bold ${fontSize}px sans-serif`;
    ctx.fillStyle = color;
    ctx.fillText(textInput, x, y);
  };

  const handleDetectionClick = (id: string) => {
    if (tool !== 'smart') return;
    setSelectedDetectionId(id);
  };

  // Update metadata of the detected nail on the output image
  const updateDetectionMetadata = (id: string, field: 'hand' | 'finger', value: string) => {
    setDetections(prev => prev.map(d => 
      d.id === id ? { ...d, [field]: value } : d
    ));
  };

  const handleAddReplacement = (targetNail: NailItem, sourceNail: NailItem) => {
     if (!sourceNail.croppedImage) return;

     // Remove existing replacement for this finger if exists
     const existingIdx = replacements.findIndex(r => r.targetNailId === targetNail.id);
     const updatedReplacements = [...replacements];
     if (existingIdx >= 0) {
         updatedReplacements.splice(existingIdx, 1);
     }

     const newRequest: ReplacementRequest = {
         finger: `${translateHand(targetNail.hand)} ${translateFinger(targetNail.finger)}`,
         targetNailId: targetNail.id,
         sourceImage: sourceNail.croppedImage
     };

     updatedReplacements.push(newRequest);
     setReplacements(updatedReplacements);
     
     // Auto-append prompt instruction if not present
     const instruction = ` 使用原图替换${newRequest.finger}`;
     if (!editPrompt.includes(instruction)) {
        setEditPrompt(prev => prev + instruction + ";");
     }
     
     // Draw Indicator on Canvas
     const canvas = canvasRef.current;
     const ctx = canvas?.getContext('2d');
     if (canvas && ctx) {
         const [ymin, xmin, ymax, xmax] = targetNail.box_2d;
         const x = (xmin / 1000) * canvas.width;
         const y = (ymin / 1000) * canvas.height;
         const w = ((xmax - xmin) / 1000) * canvas.width;
         const h = ((ymax - ymin) / 1000) * canvas.height;
         
         ctx.strokeStyle = "#00ff00";
         ctx.lineWidth = 4;
         ctx.strokeRect(x, y, w, h);
         
         ctx.font = "bold 20px sans-serif";
         ctx.fillStyle = "#00ff00";
         ctx.fillText("✓ 已替换", x, y - 8);
     }
     setSelectedDetectionId(null);
  };

  const handleSave = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.toBlob((blob) => {
        if (blob) {
          const file = new File([blob], "edited_image.png", { type: "image/png" });
          onSave(file, editPrompt, replacements);
        }
      }, 'image/png');
    }
  };

  const deleteDetection = (id: string) => {
    setDetections(prev => prev.filter(d => d.id !== id));
    if (selectedDetectionId === id) setSelectedDetectionId(null);
  };

  const selectedDetection = detections.find(d => d.id === selectedDetectionId);

  // Find matching source nail based on the CURRENT (possibly edited) metadata of the selected target nail
  const matchingSourceNail = selectedDetection && sourceAnalysis ? sourceAnalysis.nails.find(n => 
      n.hand === selectedDetection.hand && n.finger === selectedDetection.finger
  ) : null;

  return (
    <div className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4">
      <div className="bg-slate-800 border border-white/10 rounded-2xl w-full max-w-6xl h-[90vh] flex flex-col md:flex-row overflow-hidden shadow-2xl">
        
        {/* Toolbar */}
        <div className="w-full md:w-80 bg-slate-900 p-6 flex flex-col gap-6 border-r border-white/5 overflow-y-auto">
          <div>
             <h3 className="text-white font-serif text-xl mb-1">图片精修</h3>
             <p className="text-gray-400 text-xs">智能识别区域或手动框选</p>
          </div>

          {/* Prompt Input */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-purple-400 uppercase tracking-wider">修改指令 (Prompt)</label>
            <textarea
              className="w-full bg-black/30 border border-white/10 rounded-lg p-3 text-sm text-white focus:border-purple-500 outline-none h-24 resize-none"
              placeholder="例如：交换食指和无名指的款式；将背景改为白色..."
              value={editPrompt}
              onChange={(e) => setEditPrompt(e.target.value)}
            />
          </div>

          {/* Tools */}
          <div className="space-y-4">
             <div className="flex justify-between items-center">
                <label className="text-xs font-bold text-gray-500 uppercase tracking-wider">工具箱</label>
                {tool === 'smart' && (
                    <button 
                      onClick={() => setShowLabels(!showLabels)}
                      className="text-[10px] text-purple-300 hover:text-white underline"
                    >
                      {showLabels ? '隐藏标签' : '显示标签'}
                    </button>
                )}
             </div>
             
             <div className="grid grid-cols-2 gap-2">
                <button 
                 onClick={() => setTool('smart')}
                 className={`py-2 px-3 rounded text-sm font-medium transition-colors relative flex items-center justify-center gap-2 ${tool === 'smart' ? 'bg-purple-600 text-white' : 'bg-white/5 text-gray-400 hover:text-white'}`}
               >
                 <span>智能选择</span>
                 {isDetecting && <span className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-pulse"></span>}
               </button>
               
               <button 
                 onClick={() => setTool('manual_rect')}
                 className={`py-2 px-3 rounded text-sm font-medium transition-colors flex items-center justify-center gap-2 ${tool === 'manual_rect' ? 'bg-purple-600 text-white' : 'bg-white/5 text-gray-400 hover:text-white'}`}
                 title="手动框选未识别的手指"
               >
                 <span>手动框选</span>
                 <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4"></path></svg>
               </button>

               <button 
                 onClick={() => setTool('brush')}
                 className={`py-2 px-3 rounded text-sm font-medium transition-colors ${tool === 'brush' ? 'bg-purple-600 text-white' : 'bg-white/5 text-gray-400 hover:text-white'}`}
               >
                 画笔
               </button>
               <button 
                 onClick={() => setTool('text')}
                 className={`py-2 px-3 rounded text-sm font-medium transition-colors ${tool === 'text' ? 'bg-purple-600 text-white' : 'bg-white/5 text-gray-400 hover:text-white'}`}
               >
                 文字
               </button>
             </div>

             {/* --- SMART SELECTION PANEL --- */}
             {tool === 'smart' && selectedDetection && (
                 <div className="bg-purple-900/20 border border-purple-500/30 p-4 rounded-xl animate-fade-in space-y-4">
                     <div className="flex justify-between items-center border-b border-white/10 pb-2">
                        <span className="text-sm font-bold text-white flex items-center gap-2">
                           <span className="w-2 h-2 rounded-full bg-purple-400"></span>
                           区域属性
                        </span>
                        <div className="flex gap-2">
                           <button onClick={() => deleteDetection(selectedDetection.id)} className="text-red-400 hover:text-red-300 text-xs px-2">删除</button>
                           <button onClick={() => setSelectedDetectionId(null)} className="text-gray-400 hover:text-white">&times;</button>
                        </div>
                     </div>
                     
                     {/* Metadata Editor */}
                     <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className="text-[10px] text-gray-500 block mb-1">手部</label>
                                <select 
                                    value={selectedDetection.hand}
                                    onChange={(e) => updateDetectionMetadata(selectedDetection.id, 'hand', e.target.value)}
                                    className="w-full bg-black/40 border border-white/10 rounded px-2 py-1.5 text-xs text-white"
                                >
                                    <option value="left">左手</option>
                                    <option value="right">右手</option>
                                    <option value="unknown">未知</option>
                                </select>
                            </div>
                            <div>
                                <label className="text-[10px] text-gray-500 block mb-1">手指</label>
                                <select 
                                    value={selectedDetection.finger}
                                    onChange={(e) => updateDetectionMetadata(selectedDetection.id, 'finger', e.target.value)}
                                    className="w-full bg-black/40 border border-white/10 rounded px-2 py-1.5 text-xs text-white"
                                >
                                    <option value="thumb">拇指</option>
                                    <option value="index">食指</option>
                                    <option value="middle">中指</option>
                                    <option value="ring">无名指</option>
                                    <option value="pinky">小指</option>
                                    <option value="unknown">未知</option>
                                </select>
                            </div>
                        </div>
                     </div>

                     {/* Matching Source Info */}
                     <div className="bg-black/40 rounded-lg p-3 border border-white/5">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs text-gray-400">匹配到的源素材:</span>
                            {matchingSourceNail ? (
                                <span className="text-[10px] text-green-400 bg-green-900/30 px-1.5 py-0.5 rounded">已匹配</span>
                            ) : (
                                <span className="text-[10px] text-red-400 bg-red-900/30 px-1.5 py-0.5 rounded">未匹配</span>
                            )}
                        </div>
                        
                        {matchingSourceNail ? (
                             <div className="flex gap-3 items-center">
                                 {matchingSourceNail.croppedImage && (
                                     <div className="w-12 h-12 bg-white/5 rounded border border-white/10 overflow-hidden flex-shrink-0">
                                         <img src={matchingSourceNail.croppedImage} className="w-full h-full object-contain" alt="Source" />
                                     </div>
                                 )}
                                 <div className="flex-1 min-w-0">
                                     <p className="text-[10px] text-gray-500 truncate">描述: {matchingSourceNail.description}</p>
                                     <button
                                       onClick={() => handleAddReplacement(selectedDetection, matchingSourceNail)}
                                       className="mt-2 w-full py-1.5 bg-green-600 hover:bg-green-500 text-white text-xs font-bold rounded flex items-center justify-center gap-1 transition-colors"
                                     >
                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M4 2a1 1 0 011 1v2.101a7.002 7.002 0 0111.601 2.566 1 1 0 11-1.885.666A5.002 5.002 0 005.999 7H9a1 1 0 010 2H4a1 1 0 01-1-1V3a1 1 0 011-1zm.008 9.057a1 1 0 011.276.61A5.002 5.002 0 0014.001 13H11a1 1 0 110-2h5a1 1 0 011 1v3.25a1 1 0 11-2 0V13.003a7.002 7.002 0 01-11.601-2.566 1 1 0 01.61-1.276z" clipRule="evenodd" /></svg>
                                        确认替换
                                     </button>
                                 </div>
                             </div>
                         ) : (
                             <div className="text-xs text-yellow-500">
                                在源上传中找不到【{translateHand(selectedDetection.hand)}{translateFinger(selectedDetection.finger)}】。请检查源分析结果或修改上方属性。
                             </div>
                         )}
                     </div>
                 </div>
             )}

             {/* Brush/Text Controls */}
             {(tool === 'brush' || tool === 'text') && (
               <>
                 <div className="space-y-2">
                    <div className="flex justify-between text-xs text-gray-400">
                      <span>颜色</span>
                      <span>{color}</span>
                    </div>
                    <input 
                      type="color" 
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                      className="w-full h-10 rounded cursor-pointer bg-transparent border-none"
                    />
                 </div>
                 <div className="space-y-2">
                    <div className="flex justify-between text-xs text-gray-400">
                      <span>大小</span>
                      <span>{lineWidth}px</span>
                    </div>
                    <input 
                      type="range" 
                      min="1" 
                      max="50" 
                      value={lineWidth}
                      onChange={(e) => setLineWidth(Number(e.target.value))}
                      className="w-full accent-purple-500"
                    />
                 </div>
               </>
             )}
             
             {tool === 'text' && (
               <div className="space-y-2 animate-fade-in">
                 <label className="text-xs text-gray-400">输入文字 (点击图片放置)</label>
                 <input 
                   type="text"
                   value={textInput}
                   onChange={(e) => setTextInput(e.target.value)}
                   className="w-full bg-black/30 border border-white/10 rounded p-2 text-sm text-white"
                   placeholder="输入文字..."
                 />
               </div>
             )}
          </div>

          <div className="mt-auto flex flex-col gap-3">
             <button 
               onClick={handleSave}
               className="w-full py-3 bg-gradient-to-r from-purple-600 to-pink-600 text-white font-bold rounded-xl hover:shadow-lg hover:shadow-purple-500/20"
             >
               {replacements.length > 0 ? `确认替换 (${replacements.length}项) 并重绘` : '基于编辑重绘'}
             </button>
             <button 
               onClick={onCancel}
               className="w-full py-3 border border-white/10 text-gray-400 rounded-xl hover:bg-white/5"
             >
               取消
             </button>
          </div>
        </div>

        {/* Canvas Area */}
        <div ref={containerRef} className="flex-1 bg-[url('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAMUlEQVQ4T2N89uzZfwY8QFJSEp80A+OoAcMhASE+ODghA90AgEmY2kZRAwYgYQA5gCwATBg1C7w1rOAAAAAASUVORK5CYII=')] flex items-center justify-center p-8 overflow-auto relative select-none">
           
           <div className="relative inline-block shadow-2xl border border-white/20">
               <canvas
                 ref={canvasRef}
                 onMouseDown={handleMouseDown}
                 onMouseMove={handleMouseMove}
                 onMouseUp={handleMouseUp}
                 onMouseLeave={handleMouseLeave}
                 className={`max-w-full max-h-full object-contain ${tool === 'brush' ? 'cursor-crosshair' : tool === 'manual_rect' ? 'cursor-nwse-resize' : tool === 'text' ? 'cursor-text' : 'cursor-default'}`}
               />

               {/* Smart Detection Overlays */}
               {(tool === 'smart' || tool === 'manual_rect') && detections.map((det, idx) => {
                   const [ymin, xmin, ymax, xmax] = det.box_2d;
                   const isSelected = selectedDetectionId === det.id;
                   const isReplaced = replacements.some(r => r.targetNailId === det.id);
                   
                   // Alternate Label Position: Even indices top, Odd indices bottom
                   // Also add extra offset to push text outwards
                   const isTop = idx % 2 === 0;
                   
                   return (
                     <div
                        key={det.id}
                        onClick={() => handleDetectionClick(det.id)}
                        onMouseEnter={() => setHoveredDetectionId(det.id)}
                        onMouseLeave={() => setHoveredDetectionId(null)}
                        className={`absolute border-2 transition-all cursor-pointer rounded-lg
                            ${isSelected ? 'border-purple-400 bg-purple-500/20 z-10' : (hoveredDetectionId === det.id ? 'border-white bg-white/20' : 'border-transparent hover:border-white/50')}
                            ${isReplaced ? 'border-green-500 bg-green-500/10' : ''}
                        `}
                        style={{
                            top: `${ymin / 10}%`,
                            left: `${xmin / 10}%`,
                            height: `${(ymax - ymin) / 10}%`,
                            width: `${(xmax - xmin) / 10}%`,
                        }}
                     >
                       {/* Labels: Positioned outwards with a leader line metaphor (using transform) */}
                       {(showLabels || hoveredDetectionId === det.id || isSelected) && (
                           <div 
                             className={`absolute left-1/2 -translate-x-1/2 text-[10px] px-2 py-0.5 rounded whitespace-nowrap pointer-events-none z-20 shadow-sm flex flex-col items-center
                               ${isSelected ? 'bg-purple-600 text-white' : (isReplaced ? 'bg-green-600 text-white' : 'bg-black/60 text-gray-300 backdrop-blur')}
                             `}
                             style={{
                                 // Dynamic positioning: Top vs Bottom with extra margin
                                 [isTop ? 'bottom' : 'top']: '105%', 
                                 // If dense, maybe shift left/right? For now Top/Bottom alternation is a big help.
                             }}
                           >
                              {/* Simple triangle pointer */}
                              <div className={`w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent 
                                  ${isTop ? 'border-t-[4px] border-t-purple-600 absolute -bottom-1' : 'border-b-[4px] border-b-purple-600 absolute -top-1'}
                                  ${!isSelected && !isReplaced ? (isTop ? 'border-t-black/60' : 'border-b-black/60') : ''}
                                  ${isReplaced && !isSelected ? (isTop ? 'border-t-green-600' : 'border-b-green-600') : ''}
                              `}></div>
                              
                              <span className="relative z-10">{isReplaced ? '✓ ' : ''}{translateHand(det.hand)} {translateFinger(det.finger)}</span>
                           </div>
                       )}
                     </div>
                   );
               })}

               {/* Manual Rect Drag Preview */}
               {tool === 'manual_rect' && currentDragRect && (
                   <div 
                     className="absolute border-2 border-yellow-400 bg-yellow-500/20 z-30 pointer-events-none"
                     style={{
                        top: `${currentDragRect[0] / 10}%`,
                        left: `${currentDragRect[1] / 10}%`,
                        height: `${(currentDragRect[2] - currentDragRect[0]) / 10}%`,
                        width: `${(currentDragRect[3] - currentDragRect[1]) / 10}%`,
                     }}
                   >
                       <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-yellow-600 text-white text-[10px] px-2 py-0.5 rounded">
                           松开确认
                       </div>
                   </div>
               )}
           </div>

           {tool === 'smart' && isDetecting && (
             <div className="absolute top-4 left-1/2 transform -translate-x-1/2 bg-black/70 text-white px-4 py-2 rounded-full backdrop-blur-md flex items-center gap-2 text-sm pointer-events-none">
               <div className="w-3 h-3 bg-blue-500 rounded-full animate-pulse"></div>
               正在分析生成图结构...
             </div>
           )}
           
           {tool === 'smart' && !isDetecting && detections.length > 0 && !selectedDetectionId && (
             <div className="absolute top-4 left-1/2 transform -translate-x-1/2 bg-black/60 text-gray-300 px-4 py-2 rounded-full backdrop-blur-md text-xs pointer-events-none border border-white/10">
               点击指甲选框进行编辑与替换
             </div>
           )}
           
           {tool === 'manual_rect' && (
              <div className="absolute top-4 left-1/2 transform -translate-x-1/2 bg-black/60 text-yellow-300 px-4 py-2 rounded-full backdrop-blur-md text-xs pointer-events-none border border-yellow-500/30 border-dashed">
                按住鼠标左键拖拽以框选手指区域
              </div>
           )}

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
    'pinky': '小指',
    'unknown': '?'
  };
  return map[finger.toLowerCase()] || finger;
}

function translateHand(hand: string): string {
  const map: Record<string, string> = {
    'left': '左手',
    'right': '右手',
    'unknown': '未知',
    'both': '双手'
  };
  return map[hand.toLowerCase()] || '';
}

export default ImageEditor;
