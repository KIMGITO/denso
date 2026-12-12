// src/components/DevicePermissionsPanel.tsx
// What this device lets the app use (camera, location, Bluetooth...). Lives on Profile: it belongs
// to the person and the device, not the business (docs/superpowers/specs/2026-12-12-settings-one-place-design.md).

import { useState } from 'react';
import { Bell, Bluetooth, Calendar, Camera, Check, HardDrive, Image, Info, Lock, MapPin, Mic, Phone, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useDevicePermission } from '../hooks/useDevicePermission';
import { PermissionType } from '../services/devicePermissionService';
import { useOverlay } from '../hooks/useOverlay';

const ICONS: Record<string, React.ElementType> = {
  camera: Camera, photos: Image, storage: HardDrive, microphone: Mic, location: MapPin,
  notifications: Bell, bluetooth: Bluetooth, contacts: Users, calendar: Calendar, phone: Phone,
};

function permissionIcon(type: string, size: number) {
  const Icon = ICONS[type] ?? ShieldCheck;
  return <Icon size={size} />;
}

export default function DevicePermissionsPanel() {
  const {
    statuses: permissionStatuses,
    request: requestDevicePermission,
    checkAll: checkAllDevicePermissions,
    openSettings: openDeviceSettings,
    isCapacitor,
    metadata: permissionMetadata,
  } = useDevicePermission();
  const [explainingPermission, setExplainingPermission] = useState<string | null>(null);
  const [showWebSettingsGuide, setShowWebSettingsGuide] = useState(false);
  useOverlay(showWebSettingsGuide, () => setShowWebSettingsGuide(false), 'dialog');

  return (
    <>
                <div
                  id="device-permissions-manager-card"
                  className="bg-app-card border border-app-border rounded-3xl p-4 sm:p-5 flex flex-col gap-3.5 shadow-sm min-w-0"
                >
                  {/* Card Header */}
                  <div className="flex items-center justify-between gap-2 border-b border-app-border/40 pb-2.5 w-full min-w-0">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <ShieldCheck
                        size={16}
                        className="text-amber-500 shrink-0"
                      />
                      <h3
                        className="text-xs font-bold text-app-text font-display truncate"
                        title="Device permissions"
                      >
                        Device Permissions
                        
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={checkAllDevicePermissions}
                      title="Check again"
                      className="px-2 py-1 rounded-lg text-[10px] font-bold bg-amber-500/10 border border-amber-500/20 text-amber-500 hover:bg-amber-500/20 flex items-center gap-1 cursor-pointer transition shrink-0"
                    >
                      <RefreshCw size={11} className="shrink-0" />
                      <span className="lg:hidden xl:inline">Check again</span>
                    </button>
                  </div>

                  {/* Description */}
                  <p className="text-[10px] text-app-text-muted font-medium leading-relaxed">
                    What this device allows the app to use.
                  </p>

                  {/* Responsive Permissions Grid */}
                  {/* 1 column on mobile/lg (3-col dashboard), 2 columns on tablet/xl */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2.5 mt-0.5 w-full">
                    {Object.keys(permissionMetadata).map((key) => {
                      const type = key as PermissionType;
                      const meta = permissionMetadata[type];
                      const status = permissionStatuses[type];

                      
                      return (
                        <div
                          key={type}
                          className="flex items-center justify-between gap-2.5 p-2.5 bg-app-bg/50 border border-app-border/70 rounded-2xl shadow-xs hover:border-app-border transition min-w-0"
                        >
                          {/* Left: Icon & Description */}
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <div className="p-1.5 bg-amber-500/10 rounded-xl text-amber-500 shrink-0">
                              {permissionIcon(type, 14)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <span className="font-bold text-[11px] text-app-text block leading-tight truncate">
                                {meta.label}
                              </span>
                              <span className="text-[11px] text-app-text-muted font-medium block leading-tight truncate mt-0.5">
                                {meta.description}
                              </span>
                            </div>
                          </div>

                          {/* Right: Status Action/Badge */}
                          <div className="shrink-0 flex items-center">
                            {status === 'granted' && (
                              <div className="flex items-center gap-1 bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 px-2 py-0.5 rounded-lg text-[11px] font-bold">
                                <Check size={11} className="shrink-0" />
                                <span>Granted</span>
                              </div>
                            )}

                            {status === 'prompt' && (
                              <button
                                type="button"
                                onClick={() => setExplainingPermission(type)}
                                className="px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-lg text-[11px] font-bold transition cursor-pointer flex items-center gap-1 shadow-xs whitespace-nowrap"
                              >
                                <span>Request</span>
                              </button>
                            )}

                            {status === 'denied' && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isCapacitor) {
                                    openDeviceSettings();
                                  } else {
                                    setShowWebSettingsGuide(true);
                                  }
                                }}
                                className="px-2 py-0.5 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-500 rounded-lg text-[11px] font-bold transition cursor-pointer flex items-center gap-1 whitespace-nowrap"
                              >
                                <span>Blocked</span>
                              </button>
                            )}

                            {status === 'unsupported' && (
                              <div className="bg-app-border/60 text-app-text-muted px-2 py-0.5 rounded-lg text-[11px] font-bold whitespace-nowrap">
                                N/A
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
      {/* Permission Pre-Request Explanation Dialog Modal */}
      <AnimatePresence>
        {explainingPermission &&
          (() => {
            const meta =
              permissionMetadata[explainingPermission as PermissionType];
            
            return (
              <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[999] flex items-center justify-center p-4">
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className="bg-app-card border border-app-border rounded-3xl max-w-md w-full p-6 shadow-2xl flex flex-col gap-4 text-center relative animate-fade-in"
                >
                  <div className="mx-auto p-3.5 bg-amber-500/10 rounded-2xl text-amber-500 w-fit">
                    {permissionIcon(explainingPermission, 20)}
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-app-text font-display">
                      Allow {meta.label.toLowerCase()}
                    </h3>
                    <p className="text-[11px] text-app-text-muted leading-relaxed mt-2.5 font-medium px-2">
                      {meta.explanation}
                    </p>
                  </div>

                  <div className="bg-amber-500/5 border border-amber-500/10 rounded-2xl p-3 flex gap-2.5 text-left">
                    <Info
                      size={14}
                      className="text-amber-500 shrink-0 mt-0.5"
                    />
                    <p className="text-[11px] text-app-text-muted leading-relaxed font-medium">
                      You can turn this off any time.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 mt-2">
                    <button
                      type="button"
                      onClick={() => setExplainingPermission(null)}
                      className="py-2.5 bg-app-bg border border-app-border hover:bg-app-border text-app-text font-semibold rounded-xl transition cursor-pointer text-[10px]"
                    >
                      Not now
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const type = explainingPermission as PermissionType;
                        setExplainingPermission(null);
                        const status = await requestDevicePermission(type);
                        if (status === 'denied' && !isCapacitor) {
                          setShowWebSettingsGuide(true);
                        }
                      }}
                      className="py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold rounded-xl transition cursor-pointer text-[10px] shadow-md"
                    >
                      Allow Access
                    </button>
                  </div>
                </motion.div>
              </div>
            );
          })()}
      </AnimatePresence>

      {/* Web Browser Settings Guide Modal */}
      <AnimatePresence>
        {showWebSettingsGuide && (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[999] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-app-card border border-app-border rounded-3xl max-w-md w-full p-6 shadow-2xl flex flex-col gap-4 text-center"
            >
              <div className="mx-auto p-3.5 bg-red-500/10 rounded-2xl text-red-500 w-fit">
                <Lock size={20} />
              </div>

              <div>
                <h3 className="text-sm font-semibold text-app-text font-display">
                  How to allow it again
                </h3>
                <p className="text-[10px] text-app-text-muted leading-relaxed mt-2 font-medium px-4">
                  Your browser blocked this. To allow it:
                </p>
              </div>

              <div className="flex flex-col gap-2.5 text-left bg-app-bg/60 p-4 border border-app-border rounded-2xl text-[10px] font-medium text-app-text-muted">
                <div className="flex gap-2">
                  <span className="font-semibold text-amber-500">1.</span>
                  <span>
                    Click the <strong>lock</strong> or{' '}
                    <strong>Tune</strong> settings icon in your browser's
                    address bar (top left of the screen, next to the web URL).
                  </span>
                </div>
                <div className="flex gap-2">
                  <span className="font-semibold text-amber-500">2.</span>
                  <span>
                    Locate the blocked permission and change its dropdown status
                    toggle to <strong>Allow</strong>.
                  </span>
                </div>
                <div className="flex gap-2">
                  <span className="font-semibold text-amber-500">3.</span>
                  <span>
                    Reload the page.
                  </span>
                </div>
              </div>

              {isCapacitor && (
                <button
                  type="button"
                  onClick={() => {
                    openDeviceSettings();
                    setShowWebSettingsGuide(false);
                  }}
                  className="w-full py-2 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-500 font-semibold rounded-xl text-[10px] transition cursor-pointer"
                >
                  Open phone settings
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setShowWebSettingsGuide(false);
                  checkAllDevicePermissions();
                }}
                className="w-full py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold rounded-xl transition cursor-pointer text-[10px] shadow-md"
              >
                Done, check again
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
