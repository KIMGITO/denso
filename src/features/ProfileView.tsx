import { toUserMessage } from "../utils/userError";
import React, { useState } from "react";
import { useAppStore } from "../stores/appStore";
import { 
  User, Mail, Phone, Lock, ShieldCheck, 
  CheckCircle2, AlertCircle,  Upload, 
  LogOut, HelpCircle, RefreshCw, Users, Building2,
} from "lucide-react";
import { FormSheet } from "../components/shared/FormSheet";
import JoinWithCode from "../components/signup/JoinWithCode";
import StartCompanySheet from "./business/StartCompanySheet";
import { hasRolePermission, planPermissions } from "../utils/permissions";
import { normalizePhone, validatePhone } from "../utils/phoneUtils";
import UnifiedUploader from "../components/shared/UnifiedUploader";
import { formatName } from "../utils/stringUtils";
import { joinName, nameError, nameParts, type PersonName } from "../utils/personName";
import { PersonNameFields } from "../components/shared/PersonNameFields";
import { Field, TextInput } from "../components/shared/Input";
import MyEmailsCard from "./email/MyEmailsCard";
import { Loader } from '@/src/components/shared/Loader';
import NotificationSettingsPanel from "../components/NotificationSettingsPanel";
import DevicePermissionsPanel from "../components/DevicePermissionsPanel";
import { Tabs } from "../components/TabOptions";

type ProfileTab = "profile" | "notifications" | "clearances";


interface ProfileViewProps {
  onRestartTour?: () => void;
  /** Platform admins only: open the platform console. */
  onOpenConsole?: () => void;
}

export default function ProfileView({ onRestartTour, onOpenConsole }: ProfileViewProps = {}) {
  const { currentEmployee, updateProfile, showToast, logout } = useAppStore();
  
  const [joinOpen, setJoinOpen] = useState(false);
  // Anyone signed in may start a company of their own (trial, approved request or plan), whatever their role here.
  const [startOpen, setStartOpen] = useState(false);
  const partsOf = (e: typeof currentEmployee): PersonName =>
    nameParts({ first_name: e?.firstName, last_name: e?.lastName, name: e?.name });
  const [person, setPerson] = useState<PersonName>(() => partsOf(currentEmployee));
  const name = joinName(person.firstName, person.lastName);
  const [email] = useState(currentEmployee?.email || ""); // Protected email, no setEmail needed
  const [phone, setPhone] = useState(currentEmployee?.phone || "");
  const [, setPin] = useState(currentEmployee?.pin || "");
 // input to verify the existing PIN
  const [avatar, setAvatar] = useState(currentEmployee?.avatar || "");
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  // Notifications' settings button opens this screen on the Notifications tab.
  const [tab, setTab] = useState<ProfileTab>(() => {
    const asked = sessionStorage.getItem("profile_tab");
    sessionStorage.removeItem("profile_tab");
    return asked === "notifications" || asked === "clearances" ? asked : "profile";
  });

  // Sync state values when currentEmployee changes
  React.useEffect(() => {
    if (currentEmployee) {
      setPerson(partsOf(currentEmployee));
      setPhone(currentEmployee.phone);
      setPin(currentEmployee.pin || "");
      setAvatar(currentEmployee.avatar || "");
    }
  }, [currentEmployee]);

  if (!currentEmployee) {
    return (
      <div className="p-8 text-center text-app-text-muted font-sans">
        You are not signed in.
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setSuccess("");
    setError("");

    // Required details
    if (nameError(person) || !phone.trim()) {
      setError("First name and phone are needed.");
      return;
    }

    const normalizedPhone = normalizePhone(phone);
    if (!validatePhone(normalizedPhone)) {
      setError('Enter a valid phone number, e.g. 0712345678.');
      return;
    }

    const was = partsOf(currentEmployee);
    const isNameChanged = name !== currentEmployee.name || person.firstName.trim() !== was.firstName || person.lastName.trim() !== was.lastName;
    const isPhoneChanged = normalizedPhone !== currentEmployee.phone;
    const isAvatarChanged = avatar.trim() !== currentEmployee.avatar;

    if (!isNameChanged && !isPhoneChanged && !isAvatarChanged) {
      setError("No details have been changed.");
      return;
    }

    setIsSaving(true);
    try {
      await updateProfile(currentEmployee.id, {
        name: joinName(formatName(person.firstName), formatName(person.lastName)),
        firstName: formatName(person.firstName),
        lastName: formatName(person.lastName),
        email: currentEmployee.email, // email is protected and remains original
        phone: normalizedPhone,
        avatar: avatar.trim() || undefined
      });

      setSuccess("Your details are saved.");
      showToast("Profile", "Your details are saved.", avatar);
    } catch (err: any) {
      setError(toUserMessage(err, "Could not save your details. Try again."));
    } finally {
      setIsSaving(false);
    }
  };

  // Check which permissions are granted to the logged-in role
  const rolePermissions = planPermissions().map(p => ({
    ...p,
    granted: hasRolePermission(currentEmployee.role, p.code)
  }));

  return (
    <div id="profile-panel" className="h-full overflow-y-auto p-4 pb-nav space-y-5 bg-app-bg text-app-text font-sans">
      
      {/* Title */}
      <div>
        <h2 className="text-base font-semibold font-display text-app-text flex items-center gap-1.5">
          My Profile
        </h2>
        <p className="text-[11px] text-app-text-muted mt-0.5">
          Your details, alerts and what you may do.
        </p>
      </div>

      <Tabs<ProfileTab>
        tabs={[
          { id: "profile", label: "Profile" },
          { id: "notifications", label: "Notifications" },
          { id: "clearances", label: "Clearances" },
        ]}
        activeTab={tab}
        onChange={setTab}
      />

      {success && (
        <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 rounded-xl text-xs flex items-start gap-2 animate-fade-in">
          <CheckCircle2 size={14} className="shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div className="p-3 bg-red-500/10 border border-red-500/20 text-red-500 rounded-xl text-xs flex items-start gap-2 animate-fade-in">
          <AlertCircle size={14} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {tab === "profile" && (<>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        
        {/* Profile Card & Avatar Selection */}
        <div className="lg:col-span-1 bg-app-card border border-app-border rounded-2xl p-5 shadow-sm flex flex-col items-center text-center self-start gap-5">
          
          <UnifiedUploader
            onUploadSuccess={(url) => setAvatar(url)}
            allowedTypes={["image"]}
            cropAspect={1}
            cropRequired
            bucketName="employee-avatars"
            triggerElement={
              <div className="relative group cursor-pointer">
                <img
                  src={avatar || "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' fill='%23f59e0b'%3E%3Ccircle cx='50' cy='35' r='20'/%3E%3Cpath d='M20,80 C20,60 80,60 80,80'/%3E%3C/svg%3E"}
                  alt={name}
                  className="w-24 h-24 rounded-2xl object-cover border-2 border-amber-500/25 group-hover:border-amber-500 transition shadow-md"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-0 bg-black/60 rounded-2xl opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                  <Upload size={18} className="text-amber-500" />
                </div>
                <span className="absolute -bottom-2 -right-2 bg-amber-500 text-slate-950 text-[11px] font-semibold px-2.5 py-0.5 rounded-full shadow-sm">
                  {currentEmployee.role}
                </span>
              </div>
            }
          />

          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-app-text uppercase">{name || "Your name"}</h3>
          </div>


          {/* Logout Action */}
          <div className="w-full border-t border-app-border/45 pt-4 text-left flex flex-col gap-2">
            {onOpenConsole && (
              <button
                type="button"
                onClick={onOpenConsole}
                className="w-full py-2.5 border border-amber-500/40 hover:bg-amber-500/10 text-amber-600 rounded-xl text-[11.5px] font-semibold transition duration-200 cursor-pointer"
              >
                Platform console
              </button>
            )}
            <button
              type="button"
              onClick={() => setJoinOpen(true)}
              className="w-full h-11 border border-app-border hover:bg-app-bg text-app-text rounded-xl text-sm font-medium flex items-center justify-center gap-2 transition duration-200 cursor-pointer"
            >
              <Users size={16} className="text-amber-600" aria-hidden />
              <span>Join another business</span>
            </button>
            {joinOpen && (
              <FormSheet title="Join another business" subtitle="Same account, same password." onClose={() => setJoinOpen(false)}>
                <JoinWithCode showTitle={false} onDone={(r) => { if (r.status === 'joined') setJoinOpen(false); }} />
              </FormSheet>
            )}
            <button
              type="button"
              onClick={() => setStartOpen(true)}
              className="w-full h-11 border border-app-border hover:bg-app-bg text-app-text rounded-xl text-sm font-medium flex items-center justify-center gap-2 transition duration-200 cursor-pointer"
            >
              <Building2 size={16} className="text-amber-600" aria-hidden />
              <span>Start your own company</span>
            </button>
            {startOpen && <StartCompanySheet onClose={() => setStartOpen(false)} />}
            <button
              type="button"
              onClick={() => {
                logout();
                showToast("Signed out", "You are signed out.", undefined, "info");
              }}
              className="w-full py-2.5 bg-red-500/10 hover:bg-red-500/20 text-red-500 border border-red-500/20 rounded-xl text-[11.5px] font-semibold flex items-center justify-center gap-2 transition duration-200 cursor-pointer shadow-xs"
            >
              <LogOut size={13} />
              <span>Sign out</span>
            </button>
          </div>
        </div>

        {/* Update Details Form */}
        <div className="lg:col-span-2 bg-app-card border border-app-border rounded-2xl p-5 shadow-sm flex flex-col gap-4">
          <h3 className="text-xs font-bold text-app-text flex items-center gap-1.5 border-b border-app-border/45 pb-2">
            <User size={14} className="text-amber-500" /> Account Security & Information
          </h3>

          <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="sm:col-span-2">
              <PersonNameFields value={person} onChange={setPerson} />
            </div>

            <Field label={<span className="flex items-center gap-1">Email <Lock size={10} aria-hidden /> <span className="font-normal">(can't be changed here)</span></span>}>
              <TextInput type="email" value={email} disabled icon={<Mail aria-hidden />} />
            </Field>

            <Field label="Phone">
              <TextInput type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} icon={<Phone aria-hidden />} />
            </Field>


            <div className="sm:col-span-2 flex justify-end pt-2">
              <button
                type="submit"
                disabled={isSaving}
                className="w-full sm:w-auto px-6 py-2.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-semibold rounded-xl transition cursor-pointer flex items-center justify-center gap-2"
              >
                {isSaving ? (
                  <>
                    <Loader size="inline" px={14} /> Save Settings...
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={14} /> Save Profile Settings
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

      </div>

      {/* Interactive Tour Card */}
      <div className="bg-app-card border border-app-border rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-amber-500/10 text-amber-500 rounded-xl">
            <HelpCircle size={18} />
          </div>
          <div>
            <h3 className="text-xs font-bold text-app-text">Guided tour</h3>
            <p className="text-[10px] text-app-text-muted mt-0.5">Take the tour again.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            onRestartTour?.();
          }}
          className="w-full sm:w-auto px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold rounded-xl text-[10.5px] transition cursor-pointer shrink-0 shadow-sm"
        >
          Start tour
        </button>
      </div>

      <MyEmailsCard />
      </>)}

      {/* Personal settings moved here from Settings (2026-12-12): they follow the person and the device. */}
      {tab === "notifications" && (<>
      <div id="notification-settings" className="bg-app-card border border-app-border rounded-2xl p-4 shadow-sm min-w-0">
        <h3 className="text-sm font-bold text-app-text mb-1">Notifications</h3>
        <p className="text-xs text-app-text-muted mb-3">These apply to your account on every device.</p>
        <NotificationSettingsPanel />
      </div>

      <DevicePermissionsPanel />
      </>)}

      {tab === "clearances" && (
      <div className="bg-app-card border border-app-border rounded-2xl p-4 shadow-sm space-y-3">
        <h3 className="text-xs font-bold text-app-text flex items-center gap-1.5 pb-2 border-b border-app-border/45">
          <ShieldCheck size={14} className="text-amber-500" /> What your role ({currentEmployee.role}) may do
        </h3>
        {(
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-1 animate-fade-in">
            {rolePermissions.filter(perm => perm.granted).map((perm) => (
              <div
                key={perm.code}
                className="p-3.5 rounded-xl border flex items-start gap-2.5 transition-colors bg-emerald-500/5 border-emerald-500/20 text-emerald-600 dark:text-emerald-400"
              >
                <div className="p-1.5 rounded-lg shrink-0 bg-emerald-500/10 text-emerald-500">
                  <ShieldCheck size={13} />
                </div>
                <div>
                  <p className="text-[10.5px] font-bold leading-tight">
                    {perm.description || perm.code}
                  </p>
                  <span className="text-[11px] font-bold px-1.5 py-0.5 rounded inline-block mt-1.5 bg-emerald-500/10 text-emerald-500">
                    Allowed
                  </span>
                </div>
              </div>
            ))}
            {rolePermissions.filter(perm => perm.granted).length === 0 && (
              <div className="col-span-full p-4 text-center text-[11px] text-app-text-muted italic bg-app-bg border border-app-border rounded-xl">
                Your role has no permissions yet.
              </div>
            )}
          </div>
        )}
      </div>
      )}
    </div>
  );
}
