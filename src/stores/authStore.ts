// src/stores/authStore.ts
import { loadSupplierAccounts, type SupplierAccount } from "../services/supplierPortal";
import { create } from "zustand";
import { User, Business, BusinessMembership, Invitation, Employee, Shift, EmployeeRole } from "../types";
import { onBranchChange, useBusinessStore } from "./businessStore";
import { useNotificationStore } from "./notificationStore";
import { isSupabaseConfigured, getSupabase, onSessionRevoked } from "../services/supabaseClient";
import { SupabaseService } from "../services/supabaseService";
import { allowedBusinessIdsForHost } from "../utils/tenantHost";
import { getApiUrl, safeFetch } from "../utils/apiUtils";
import { EmailService } from "../services/emailService";
import { AuthOtpService } from "../services/authOtpService";
import { toUserMessage } from "../utils/userError";
import { nativePlatformService } from "../core/native/NativePlatformService";
import { notificationService } from "../core/native/NotificationService";
import { startAlarmSync, clearAlarms } from "../services/notifications/alarmSync";
import { NotificationService } from "../services/notifications/notificationService";
import { NotificationRepository } from "../services/notifications/notificationRepository";
import { NotificationPreferences } from "../services/notifications/notificationPreferences";
import { realtimeService } from "../services/realtimeService";
import { ProductRepository, TransactionRepository, CustomerRepository, ExpenseRepository, ExpenseCategoryRepository, InventoryAdjustmentRepository } from "../services/repositories";
import { useCartStore } from "./cartStore";
import { useUiStore } from "./uiStore";
import { useExtraModulesStore } from "./extraModulesStore";
import { PermissionCode, ALL_PERMISSIONS } from "../utils/permissions";
import { markBranchChosen, clearBranchChoice } from "../utils/branchChoice";
import { toUuid } from "../utils/idUtils";
import { formatToE164 } from "../utils/phoneUtils";
import { fetchTeam, saveTeamMember as saveTeamMemberRpc, openWorkspace, leaveBusiness as leaveBusinessRpc, MISSING_FUNCTION, type TeamMemberChanges } from "../services/team";

interface AuthState {
  // Existing state for backwards compatibility
  employees: Employee[];
  currentEmployee: Employee | null;
  /** Businesses this person signs in to as a supplier (no staff membership there). */
  supplierAccounts: SupplierAccount[];
  activeShift: Shift | null;
  shifts: Shift[];
  login: (pin: string) => boolean;
  logout: () => void;
  restoreActiveShift: () => Promise<void>;
  punchIn: () => Promise<boolean>;
  punchOut: () => Promise<boolean>;
  toggleTask: (taskId: string) => void;
  updateEmployeePin: (employeeId: string, newPin: string) => void;
  addShiftSale: (finalTotal: number) => void;
  createWorker: (worker: { name: string; email: string; phone: string; role: string; avatar?: string; assignedBranches?: string[] }) => void;
  deleteWorker: (id: string) => Promise<void>;
  setupNewWorkerPin: (emailOrPhone: string, pin: string) => { success: boolean; error?: string; employee?: Employee };
  updateProfile: (id: string, updates: { name: string; email: string; phone: string; pin?: string; avatar?: string; role?: any; assignedBranches?: string[] }) => Promise<void>;
  /** Saves a worker of the open business in one call and shows the saved record (no reload). */
  saveTeamMember: (userId: string, changes: TeamMemberChanges) => Promise<Employee>;
  /** Reloads only the open business's team and invitations (realtime and after removing someone). */
  reloadTeam: () => Promise<void>;
  /** Leave a business yourself; your account and other businesses stay. */
  leaveBusiness: (businessId: string) => Promise<void>;
  /** The business being opened right now, for the switcher's loading state. */
  switchingBusinessId: string | null;
  setEmployees: (employees: Employee[]) => void;

  // New Online Auth & Onboarding state
  users: User[];
  memberships: BusinessMembership[];
  invitations: Invitation[];
  currentUser: User | null;
  currentBusinessId: string | null;
  emailVerificationCode: string | null;
  ownerExists: boolean;
  /** Only the person who set up the system (or the very first sign-up) may create a business. */
  canCreateBusiness: boolean;

  // New Actions
  checkOwnerExists: () => Promise<boolean>;
  signUpOwner: (name: string, email: string, phone: string, password?: string) => Promise<{ success: boolean; error?: string }>;
  verifyEmailCode: (email: string, code: string) => Promise<{ success: boolean; error?: string }>;
  /** planCode: platform admin only, a new company on that plan without payment. */
  createBusinessWithOwner: (name: string, type: string, country: string, currency: string, logoUrl?: string, description?: string, address?: string, planCode?: string) => Promise<{ success: boolean; error?: string }>;
  loginOnline: (emailOrPhone: string, password?: string) => Promise<{ success: boolean; error?: string; emailConfirmRequired?: boolean }>;
  inviteUser: (name: string, email: string, phone: string, role: EmployeeRole, optionalMessage?: string) => Promise<{ success: boolean; error?: string; invitation?: Invitation }>;
  /** Opens another business after the server confirms the membership. False = refused. */
  switchBusiness: (businessId: string) => Promise<boolean>;
  revokeInvitation: (id: string) => Promise<void>;
  initializeAuthStateListener: () => (() => void);
  hydrateAuthSessionData: (authUser: any, force?: boolean, quiet?: boolean) => Promise<void>;
  /** Reloads the signed-in person's role, profile and team, e.g. after an admin changes them. */
  refreshSession: () => Promise<void>;
  isInitializing: boolean;
  isHydrating: boolean;
  initializationError: string | null;
  performInitialization: () => Promise<void>;
  sendPasswordResetOtp: (email: string) => Promise<{ success: boolean; error?: string }>;
  verifyPasswordResetOtp: (email: string, code: string) => Promise<{ success: boolean; error?: string }>;
  updatePassword: (password: string, recovery?: { email: string; code: string }) => Promise<{ success: boolean; error?: string }>;
  updateEmailDuringVerification: (newEmail: string) => Promise<{ success: boolean; error?: string }>;
  dbPermissions: { role: string; permission: string; granted: boolean }[];
  /**
   * The signed-in member's own permissions as the database decides them (my_permissions:
   * Roles-screen overrides, then the DB defaults), the same rule has_permission enforces.
   * null until loaded or when the call failed.
   */
  myPermissions: { role: string; fullAccess: boolean; codes: string[] } | null;
  loadPermissionsFromDatabase: () => Promise<void>;
  saveRolePermissions: (role: string, permissions: PermissionCode[]) => Promise<void>;
}

// Helpers to compute backward-compatible operator values
const computeCurrentEmployee = (
  user: User | null,
  bizId: string | null,
  membershipsList: BusinessMembership[],
  activeShiftObj: Shift | null
): Employee | null => {
  if (!user || !bizId) return null;
  const membership = membershipsList.find((m) => m.userId === user.id && m.businessId === bizId);
  if (!membership) return null;

  return {
    id: user.id,
    name: user.name,
    role: membership.role,
    email: user.email,
    phone: user.phone,
    pin: "", // PIN authentication is obsolete
    activeShiftId: activeShiftObj?.id || null,
    avatar: user.avatar || "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' fill='%23f59e0b'%3E%3Ccircle cx='50' cy='35' r='20'/%3E%3Cpath d='M20,80 C20,60 80,60 80,80'/%3E%3C/svg%3E",
    assignedBranches: [bizId],
    tasks: [
      { id: "task-1", text: "Count stock at the end of the day", completed: false },
      { id: "task-2", text: "Verify cash and mobile checkout transactions", completed: true }
    ]
  };
};

const computeEmployeesList = (bizId: string | null, usersList: User[], membershipsList: BusinessMembership[]): Employee[] => {
  if (!bizId) return [];
  // Platform support (a time-limited visitor the Owner allowed) is not on the team.
  const activeMemberships = membershipsList.filter((m) => m.businessId === bizId && m.status === "Active" && m.role !== "Support");
  return activeMemberships.map((m) => {
    const user = usersList.find((u) => u.id === m.userId);
    return {
      id: user?.id || `usr-${m.id}`,
      name: user?.name || "Unknown Operator",
      role: m.role,
      email: user?.email || "",
      phone: user?.phone || "",
      pin: "",
      activeShiftId: null,
      avatar: user?.avatar || "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' fill='%23f59e0b'%3E%3Ccircle cx='50' cy='35' r='20'/%3E%3Cpath d='M20,80 C20,60 80,60 80,80'/%3E%3C/svg%3E",
      assignedBranches: [bizId],
      tasks: []
    };
  });
};

// ---------------------------------------------------------------------------
// PRESENCE HEARTBEAT
// Updates the employee's last_seen_at column in Supabase every 2 minutes
// while the app is active. Provides reliable server-side presence tracking.
// Derived status (consumers):
//   Online  = last_seen_at within the last 3 minutes
//   Away    = last_seen_at between 3 and 10 minutes ago
//   Offline = last_seen_at older than 10 minutes or NULL
// Returns a cleanup function that stops the interval.
// ---------------------------------------------------------------------------
function startPresenceHeartbeat(businessId: string | null, userId: string): () => void {
  if (!businessId || !userId) return () => {};

  const supabase = getSupabase();

  // touch_my_presence works for every role; staff records themselves need staff.update.
  const sendBeat = () => {
    supabase
      .rpc("touch_my_presence", { p_business_id: toUuid(businessId) })
      .then(({ error }) => {
        if (error) {
          console.warn("[Presence] Heartbeat failed:", error.message);
        }
      });
  };

  // Send an immediate beat so the user appears online right away
  sendBeat();

  const intervalId = setInterval(sendBeat, 120000); // every 2 minutes

  return () => clearInterval(intervalId);
}

/** The open business's invitations (the Workers screen lists them). null when unreadable. */
async function fetchInvitations(bizId: string): Promise<Invitation[] | null> {
  const { data, error } = await getSupabase().from("invitations").select("*").eq("business_id", bizId);
  if (error || !data) return null;
  return data.map((i) => ({
    id: i.id,
    businessId: i.business_id,
    name: i.name,
    email: i.email || "",
    phone: i.phone || "",
    role: i.role,
    invitationToken: "",
    expiresAt: i.expires_at,
    status: i.status,
    invitedBy: i.invited_by || "",
  }));
}

/** The signed-in person as the open business knows them: its own record (name, number, title). */
function withBusinessRecord(current: Employee | null, team: Employee[] | null): Employee | null {
  if (!current || !team) return current;
  const mine = team.find((e) => e.id === current.id);
  if (!mine) return current;
  return { ...current, ...mine, activeShiftId: current.activeShiftId, tasks: current.tasks, role: current.role };
}

export const useAuthStore = create<AuthState>((set, get) => {
  let teamReloadTimer: ReturnType<typeof setTimeout> | null = null;
  let unsubPerms: (() => void) | null = null;
  let unsubMembership: (() => void) | null = null;
  let unsubPresence: (() => void) | null = null;
  // A refresh asked for while one is running runs again afterwards, so no change is missed.
  let hydrateAgain = false;
  let refreshTimer: ReturnType<typeof setTimeout> | null = null;
  let lastFocusRefresh = 0;
  // Sign-out: bumping the epoch makes any sign-in data still loading throw itself
  // away, so a slow request can't put the signed-out person back on screen.
  let authEpoch = 0;
  let signOutInFlight: Promise<void> | null = null;
  const settleSignOut = async () => {
    if (signOutInFlight) await signOutInFlight.catch(() => undefined);
  };
  const withTimeout = <T,>(p: Promise<T>, ms: number) =>
    Promise.race([p, new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), ms))]);

  // The database says this session was signed out (here or on another device).
  onSessionRevoked(() => {
    if (get().currentUser && !signOutInFlight) get().logout();
  });

  if (typeof window !== "undefined" && typeof document !== "undefined") {
    const refreshOnReturn = () => {
      if (document.visibilityState !== "visible" || !get().currentUser) return;
      if (Date.now() - lastFocusRefresh < 30000) return;
      lastFocusRefresh = Date.now();
      get().refreshSession().catch(console.error);
    };
    document.addEventListener("visibilitychange", refreshOnReturn);
    window.addEventListener("focus", refreshOnReturn);
  }

  return {
    // Basic state
    users: [],
    memberships: [],
    invitations: [],
    currentUser: null,
    currentBusinessId: null,
    emailVerificationCode: null,
    ownerExists: true,
    canCreateBusiness: false,
    isInitializing: true,
    isHydrating: false,
    initializationError: null,
    dbPermissions: [],
    myPermissions: null,

    // Backward-compatible properties
    employees: [],
    switchingBusinessId: null,
    currentEmployee: null,
    supplierAccounts: [],
    activeShift: null,
    shifts: [],

     // Check if any owner account exists in Supabase
    checkOwnerExists: async () => {
      try {
        const supabase = getSupabase();
        const { data, error } = await supabase.rpc("check_owner_exists");
        if (error) throw error;
        set({ ownerExists: !!data });
        return !!data;
      } catch (err) {
        console.error("Failed to check owner existence:", err);
        return true; // Graceful fallback
      }
    },

    performInitialization: async () => {
      set({ isInitializing: true, initializationError: null });
      const supabase = getSupabase();

      // Create a promise that rejects after 10 seconds
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("The connection timed out. Check your internet and try again.")), 10000)
      );

      try {
        await Promise.race([
          (async () => {
            let user = null;
            try {
              const { data } = await supabase.auth.getUser();
              user = data?.user;
            } catch (e) {
              console.warn("Failed to get authenticated user during init:", e);
            }

            if (user) {
              await get().hydrateAuthSessionData(user);
            } else {
              localStorage.removeItem("kkm_current_user_id_v2");
              const { data: ownerData, error: ownerErr } = await supabase.rpc("check_owner_exists");
              if (ownerErr) throw ownerErr;
              set({ ownerExists: !!ownerData });
            }
          })(),
          timeoutPromise
        ]);
        set({ isInitializing: false, initializationError: null });
        sessionStorage.removeItem("kkm_init_retry_count");
      } catch (err: any) {
        console.error("Failed to initialize authentication:", err);
        
        const retryCountStr = sessionStorage.getItem("kkm_init_retry_count");
        const retryCount = retryCountStr ? parseInt(retryCountStr, 10) : 0;
        
        if (retryCount < 4) {
          sessionStorage.setItem("kkm_init_retry_count", String(retryCount + 1));
          console.warn(`Init failed. Automatically reloading browser (attempt ${retryCount + 1}/4)...`);
          window.location.reload();
          return;
        }

        sessionStorage.removeItem("kkm_init_retry_count");
        set({
          isInitializing: false,
          initializationError: toUserMessage(err, "Failed to initialize application connection.")
        });
      }
    },

    // Initialize Auth state change listener
    initializeAuthStateListener: () => {
      const supabase = getSupabase();
      
      // Load initial session
      get().performInitialization();

      const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
        if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
          if (session?.user) {
            await get().hydrateAuthSessionData(session.user);
          }
        } else if (event === "SIGNED_OUT") {
          // Ended outside a logout click (other tab, refresh refused): full cleanup.
          if (get().currentUser && !signOutInFlight) {
            get().logout();
            return;
          }
          // Clear cached state
          set({
            currentUser: null,
            currentEmployee: null,
            supplierAccounts: [],
            canCreateBusiness: false,
            currentBusinessId: null,
            memberships: [],
            users: [],
            employees: [],
            activeShift: null,
            shifts: []
          });
          await get().checkOwnerExists();
          set({ isInitializing: false });
        }
      });

      return () => {
        subscription.unsubscribe();
      };
    },

    // Hydrate all user, membership, and business settings once authenticated
    refreshSession: () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      return new Promise<void>((resolve) => {
        refreshTimer = setTimeout(async () => {
          refreshTimer = null;
          try {
            if (signOutInFlight) return resolve();
            const { data } = await getSupabase().auth.getSession();
            const user = data.session?.user;
            if (user) await get().hydrateAuthSessionData(user, true, true);
          } catch (err) {
            console.error("Could not refresh the session:", err);
          }
          resolve();
        }, 250);
      });
    },

    hydrateAuthSessionData: async (authUser, force = false, quiet = false) => {
      if (signOutInFlight) return;
      const epoch = authEpoch;
      if (get().isHydrating) {
        if (force) hydrateAgain = true;
        return;
      }
      
      const currentUser = get().currentUser;
      if (!force && currentUser && currentUser.id === authUser.id && currentUser.email === authUser.email) {
        return;
      }

      set({ isHydrating: true });
      try {
        const supabase = getSupabase();

        // 1. Fetch user profile
        const { data: profile, error: profileErr } = await supabase
          .from("users")
          .select("*")
          .eq("auth_user_id", authUser.id)
          .maybeSingle();

        if (profileErr) throw profileErr;
        
        let activeProfile = profile;
        if (!profile) {
          // Fallback user profile creation in case trigger delay
          const { data: newProfile, error: insErr } = await supabase
            .from("users")
            .insert({
              auth_user_id: authUser.id,
              name: authUser.user_metadata?.name || authUser.email?.split("@")[0] || "User",
              email: authUser.email,
              phone: authUser.user_metadata?.phone || authUser.phone || "",
              is_verified: authUser.email_confirmed_at ? true : false
            })
            .select()
            .single();

          if (insErr) throw insErr;
          activeProfile = newProfile;
        }

        const mappedUser: User = {
          id: activeProfile.id,
          name: activeProfile.name,
          email: activeProfile.email,
          phone: activeProfile.phone || "",
          avatar: activeProfile.avatar || "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' fill='%23f59e0b'%3E%3Ccircle cx='50' cy='35' r='20'/%3E%3Cpath d='M20,80 C20,60 80,60 80,80'/%3E%3C/svg%3E",
          isVerified: activeProfile.is_verified || false
        };

        // 2. Fetch memberships
        const { data: memsData, error: memsErr } = await supabase
          .from("business_memberships")
          .select("*")
          .eq("user_id", mappedUser.id)
          .eq("status", "Active");

        if (memsErr) throw memsErr;

        // <name>-app.<domain> opens only that business: memberships elsewhere are left out.
        const hostBizIds = await allowedBusinessIdsForHost();
        const mappedMems: BusinessMembership[] = (memsData || [])
          .filter(m => !hostBizIds || hostBizIds.includes(m.business_id))
          .map(m => ({
          id: m.id,
          businessId: m.business_id,
          userId: m.user_id,
          role: m.role,
          status: m.status,
          joinedAt: m.joined_at
        }));

        // 3. Resolve active business ID
        let activeBizId = localStorage.getItem("kkm_current_business_id_v2");
        if (mappedMems.length > 0) {
          const hasActive = mappedMems.some(m => m.businessId === activeBizId);
          if (!hasActive || !activeBizId) {
            activeBizId = mappedMems[0].businessId;
            localStorage.setItem("kkm_current_business_id_v2", activeBizId);
          }
          useBusinessStore.getState().setActiveBusinessId(activeBizId);
        } else {
          activeBizId = null;
        }

        // 4. The open business's team (its own worker records) and invitations, together.
        let teamUsers: User[] = [mappedUser];
        let bizMemberships: BusinessMembership[] = mappedMems;
        let team: Employee[] | null = null;

        if (activeBizId) {
          const [teamResult, invites] = await Promise.all([
            fetchTeam(activeBizId).catch((e) => {
              console.error("Could not load the team:", e);
              return null;
            }),
            fetchInvitations(activeBizId),
          ]);
          team = teamResult;
          if (invites) set({ invitations: invites });

          // An older database (no get_team): the team from memberships and account rows.
          if (!team) {
            const { data: teamMems, error: teamMemsErr } = await supabase
              .from("business_memberships")
              .select("*")
              .eq("business_id", activeBizId)
              .eq("status", "Active");

            if (!teamMemsErr && teamMems) {
              bizMemberships = teamMems.map(m => ({
                id: m.id,
                businessId: m.business_id,
                userId: m.user_id,
                role: m.role,
                status: m.status,
                joinedAt: m.joined_at
              }));

              const { data: teamUsersData, error: teamUsersErr } = await supabase
                .from("users")
                .select("*")
                .in("id", teamMems.map(m => m.user_id));

              if (!teamUsersErr && teamUsersData) {
                teamUsers = teamUsersData.map(u => ({
                  id: u.id,
                  name: u.name,
                  email: u.email,
                  phone: u.phone || "",
                  avatar: u.avatar || "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' fill='%23f59e0b'%3E%3Ccircle cx='50' cy='35' r='20'/%3E%3Cpath d='M20,80 C20,60 80,60 80,80'/%3E%3C/svg%3E",
                  isVerified: u.is_verified || false
                }));
              }
            }
          }
        }

        // Someone at a supplier: no staff membership, but a supplier account (supplier portal).
        let supplierAccounts: SupplierAccount[] = [];
        if (mappedMems.length === 0) {
          supplierAccounts = await loadSupplierAccounts().catch(() => []);
        }

        // The server decides who may create a business; anything unclear means no.
        const { data: canCreate } = await supabase.rpc("can_create_business");
        const canCreateBusiness = canCreate === true;

        // Signed out while this was loading: show nothing of it.
        if (epoch !== authEpoch) return;

        // Set auth state
        set({
          supplierAccounts,
          canCreateBusiness,
          currentUser: mappedUser,
          currentBusinessId: activeBizId,
          memberships: mappedMems,
          users: teamUsers,
          employees: team ?? computeEmployeesList(activeBizId, teamUsers, bizMemberships),
          currentEmployee: withBusinessRecord(computeCurrentEmployee(mappedUser, activeBizId, mappedMems, get().activeShift), team)
        });

        // Set local storage for fast session restoration check
        localStorage.setItem("kkm_current_user_id_v2", mappedUser.id);

        // Load database permissions
        await get().loadPermissionsFromDatabase();

        // Subscribe to real-time changes on role_permissions table
        if (unsubPerms) unsubPerms();
        if (activeBizId) {
          const filterString = `business_id=eq.${toUuid(activeBizId)}`;
          const channel = supabase
            .channel("realtime-role-permissions")
            .on(
              "postgres_changes",
              { event: "*", schema: "public", table: "role_permissions", filter: filterString },
              () => {
                get().loadPermissionsFromDatabase();
              }
            )
            .subscribe();

          unsubPerms = () => {
            supabase.removeChannel(channel);
          };
        }

        // Push: asks for notification permission (Android 13+) right after sign-in, then saves
        // this phone's token (NotificationService's "registration" listener does the saving).
        // Reminders are copied to the phone as real alarms either way.
        notificationService.registerPush().catch((e) => console.warn("[PUSH_REGISTRATION] error:", e));
        startAlarmSync(mappedUser.id);

        // Follow changes to this person's roles, the team and its invitations, so a
        // promotion, a renamed worker or an accepted invitation shows without signing in again.
        if (unsubMembership) unsubMembership();
        if (mappedUser.id) {
          // My own memberships (a role changed, added to or removed from a business): full reload.
          const refresh = () => {
            get().refreshSession().catch(console.error);
          };
          // Someone else on this business's team changed: reload the team only, not the session.
          const teamChanged = () => {
            if (teamReloadTimer) clearTimeout(teamReloadTimer);
            teamReloadTimer = setTimeout(() => {
              teamReloadTimer = null;
              get().reloadTeam().catch(console.error);
            }, 300);
          };
          let teamChannel = supabase
            .channel(`realtime-team-${mappedUser.id}`)
            .on(
              "postgres_changes",
              { event: "*", schema: "public", table: "business_memberships", filter: `user_id=eq.${toUuid(mappedUser.id)}` },
              refresh
            );
          if (activeBizId) {
            // Only this business's rows (the open workspace); the database's row rules apply too.
            const bizFilter = `business_id=eq.${toUuid(activeBizId)}`;
            teamChannel = teamChannel
              .on("postgres_changes", { event: "*", schema: "public", table: "business_memberships", filter: bizFilter }, teamChanged)
              .on("postgres_changes", { event: "*", schema: "public", table: "employees", filter: bizFilter }, teamChanged)
              .on("postgres_changes", { event: "*", schema: "public", table: "invitations", filter: bizFilter }, teamChanged);
          }
          teamChannel.subscribe();

          unsubMembership = () => {
            supabase.removeChannel(teamChannel);
          };
        }

        // Initialize Realtime subscriptions
        realtimeService.initRealtimeSubscriptions();

        // Load existing notifications for the active business
        // CRITICAL FIX: Without this, the in-memory notifications array starts empty
        // on app startup, so the Messages page shows nothing even though rows exist
        // in the database (which is why push notifications still work — those are
        // fired by the Supabase DB webhook, completely independent of the client).
        if (activeBizId) {
          NotificationRepository.loadFromSupabase(activeBizId).catch(console.error);
        }

        // Initialize the Schedule Reminder feed (in-app staff reminders) filtered
        // by the current user. Subscribes to realtime on the notifications table.
        useNotificationStore.getState().initScheduleReminders();

        // Start the server-side presence heartbeat: update employees.last_seen_at
        // every 2 minutes while the app is active. Derived status:
        //   Online  = last_seen_at within 3 minutes
        //   Away    = last_seen_at between 3–10 minutes
        //   Offline = last_seen_at older than 10 minutes or NULL
        if (unsubPresence) unsubPresence();
        unsubPresence = startPresenceHeartbeat(activeBizId, mappedUser.id);
      } catch (err) {
        console.error("Failed to hydrate auth session:", err);
        // A background refresh keeps what's on screen; only sign-in clears it.
        if (quiet) return;
        // Explicitly clear auth states and sign out if database validation fails
        set({
          currentUser: null,
          currentEmployee: null,
          supplierAccounts: [],
          currentBusinessId: null,
          memberships: [],
          users: [],
          employees: [],
          activeShift: null,
          shifts: []
        });
        const supabase = getSupabase();
        await supabase.auth.signOut().catch(console.error);
      } finally {
        set({ isHydrating: false });
        if (hydrateAgain && !signOutInFlight) {
          hydrateAgain = false;
          get().refreshSession().catch(console.error);
        }
      }
    },

    // PIN Authentication bypass (Obsolete)
    login: (pin) => {
      console.warn("Local PIN login is disabled. Use Supabase email/password login.");
      return false;
    },

    logout: async () => {
      if (signOutInFlight) return signOutInFlight;
      authEpoch++;
      const supabase = getSupabase();
      const pushToken = notificationService.getPushToken();

      // 1. Instantly: stop every listener and wipe everything on screen. With no
      //    current user the app shows the sign-in screen on this same click.
      if (unsubPerms) {
        unsubPerms();
        unsubPerms = null;
      }
      if (unsubMembership) {
        unsubMembership();
        unsubMembership = null;
      }
      if (unsubPresence) {
        unsubPresence();
        unsubPresence = null;
      }
      if (refreshTimer) {
        clearTimeout(refreshTimer);
        refreshTimer = null;
      }
      hydrateAgain = false;

      // Explicitly clear local variables and persistent storage caches
      clearBranchChoice();
      localStorage.removeItem("kkm_current_user_id_v2");
      localStorage.removeItem("kkm_current_business_id_v2");
      localStorage.removeItem("kkm_businesses_v1");
      localStorage.removeItem("kkm_active_business_id_v1");
      localStorage.removeItem("kkm_ai_chat_history_v1");
      localStorage.removeItem("kkm_perm_search_target");
      localStorage.removeItem("kkm_calendar_collapsed");
      localStorage.removeItem("kkm_suggestions_collapsed");
      localStorage.removeItem("kkm_schedules_v1");
      localStorage.removeItem("kkm_feedback_comments_v1");
      localStorage.removeItem("kkm_purchases_v1");
      localStorage.removeItem("kkm_recipes_v1");
      localStorage.removeItem("kkm_production_v1");
      localStorage.removeItem("kkm_assets_v1");
      localStorage.removeItem("kkm_files_v1");
      localStorage.removeItem("kkm_audit_logs_v1");
      localStorage.removeItem("kkm_ai_insights_v1");
      localStorage.removeItem("kkm_payments_v1");
      localStorage.removeItem("kkm_notifications_list_v1");
      localStorage.removeItem("kkm_schedules_v1_store");
      localStorage.removeItem("kkm_pending_actions_v1");
      localStorage.removeItem("kkm_notification_scheduled_tasks_v1");

      // Clear local repositories to prevent data leaking
      NotificationRepository.clearMemory();
      NotificationPreferences.clear();
      ProductRepository.setAll([]);
      TransactionRepository.setAll([]);
      CustomerRepository.setAll([]);
      ExpenseRepository.setAll([]);
      ExpenseCategoryRepository.setAll([]);
      InventoryAdjustmentRepository.setAll([]);

      // Clear other stores
      useBusinessStore.getState().setBusinesses([]);
      useBusinessStore.getState().setActiveBusinessId("");
      useCartStore.getState().clearCart();
      useCartStore.getState().selectCustomer(null);

      // Reset UI store state
      useUiStore.setState({
        showNav: true,
        selectedCustomerId: null,
        activeInvoiceData: null,
        activeTab: "home",
        tabHistory: []
      });

      // Clear the Schedule Reminder realtime channel + feed to prevent
      // duplicate channel errors on next login.
      try {
        const reminderUnsub = (window as any).__kkm_reminder_unsub__;
        if (typeof reminderUnsub === "function") reminderUnsub();
        (window as any).__kkm_reminder_unsub__ = null;
      } catch (e) {
        console.warn("[AuthStore] Failed to clean Schedule Reminder channel:", e);
      }
      useNotificationStore.setState({ scheduleReminders: [], unreadReminderCount: 0 });

      // Clear the in-memory notification repository so stale data from the
      // previous session doesn't leak into the next login. Unlike
      // clearAllNotifications(), this does NOT soft-delete any rows from
      // the database, so the user's notification history is preserved.
      NotificationRepository.clearMemory();
      useNotificationStore.getState().clearToast();
      useNotificationStore.setState({ notifications: [], unreadCount: 0 });

      // Clear extra modules store state
      useExtraModulesStore.setState({
        purchases: [],
        recipes: [],
        productionBatches: [],
        assets: [],
        storageFiles: [],
        auditLogs: [],
        aiInsights: [],
        payments: []
      });

      // Unsubscribe realtime channels
      realtimeService.unsubscribeAll();

      set({
        currentUser: null,
        currentEmployee: null,
        supplierAccounts: [],
        canCreateBusiness: false,
        currentBusinessId: null,
        memberships: [],
        users: [],
        employees: [],
        activeShift: null,
        shifts: [],
        dbPermissions: [],
        myPermissions: null
      });

      useNotificationStore.getState().showToast(
        "Signed out",
        "You have been signed out.",
        undefined,
        "info"
      );

      // 2. In the background: end the session on the server, so the database
      //    refuses this sign-in from now on.
      signOutInFlight = (async () => {
        // While the session still works: this phone stops getting this person's pushes and alarms.
        if (pushToken) {
          await withTimeout(SupabaseService.unregisterDeviceToken(pushToken).catch(() => undefined), 3000);
        }
        await clearAlarms().catch(() => undefined);

        // Only this device's session; the person stays signed in on their other devices.
        let ended = false;
        try {
          const result = await withTimeout(supabase.auth.signOut({ scope: "local" }), 8000);
          ended = !!result && !result.error;
          if (result?.error) console.error("Sign-out error:", result.error);
        } catch (err) {
          console.error("Sign-out error:", err);
        }
        // Offline or the server didn't answer: still forget the session on this device.
        if (!ended) {
          try {
            await (supabase.auth as any)._removeSession?.();
          } catch {
            /* ignore */
          }
          try {
            const key = (supabase.auth as any).storageKey;
            if (key) {
              localStorage.removeItem(key);
              localStorage.removeItem(`${key}-code-verifier`);
              localStorage.removeItem(`${key}-user`);
            }
          } catch {
            /* ignore */
          }
        }
      })().finally(() => {
        signOutInFlight = null;
      });
      return signOutInFlight;
    },

    // Owner Account Creation
    signUpOwner: async (name, email, phone, password) => {
      if (!password) return { success: false, error: "Enter a password." };
      try {
        const supabase = getSupabase();

        // 1. SignUp through Supabase Auth
        await settleSignOut();
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password: password,
          options: {
            data: {
              name: name.trim(),
              phone: formatToE164(phone)
            }
          }
        });

        if (error) {
          // Map known Supabase error messages to friendly text
          const msg = toUserMessage(error, "");
          if (msg.includes("User already registered") || msg.includes("already been registered")) {
            return { success: false, error: "This email already has an account. Sign in or use another email." };
          }
          if (msg.includes("Password should be")) {
            return { success: false, error: "Password must be at least 6 characters long." };
          }
          throw error;
        }

        // An email that already has an account comes back as a stand-in user with no
        // sign-in methods (Supabase hides that it exists). Stop here: no code, no new account.
        if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          return { success: false, error: "This email already has an account. Sign in, or use Forgot password." };
        }

        // 2. Send verification code
        const otpRes = await AuthOtpService.sendSignupCode(email.trim(), name.trim());
        if (!otpRes.success) return otpRes;

        useNotificationStore.getState().showToast(
          "Verification code sent",
          `We sent a 6-digit code to ${email}.`,
          undefined,
          "success"
        );

        set({ ownerExists: true });

        return { success: true };
      } catch (err: any) {
        console.error("Owner registration failed:", err);
        return { success: false, error: toUserMessage(err, "Could not create the account. Check your connection and try again.") };
      }
    },

    // verifyEmailCode stub (Supabase Auth link-clicks verify the email directly)
    verifyEmailCode: async (email, code) => AuthOtpService.verifySignupCode(email.trim(), code.trim()),

    // Create Business with Owner (via PostgreSQL RPC to bypass RLS dependencies)
    createBusinessWithOwner: async (name, type, country, currency, logoUrl, description, address, planCode) => {
      try {
        const supabase = getSupabase();
        
        const { data: newBizId, error: rpcErr } = await supabase.rpc("create_business_with_owner", {
          p_name: name.trim(),
          p_type: type,
          p_country: country,
          p_currency: currency,
          p_logo_url: logoUrl || "",
          p_description: description || `${name} branch`,
          p_address: address || `${country} Outlet`,
          ...(planCode ? { p_plan_code: planCode, p_new_company: true } : {}),
        });

        if (rpcErr) throw rpcErr;

        // Force hydration refresh
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          localStorage.setItem("kkm_current_business_id_v2", newBizId);
          await get().hydrateAuthSessionData(user, true);
        }

        useNotificationStore.getState().showToast(
          "Business ready",
          `${name} is set up and ready to use.`,
          undefined,
          "success"
        );

        return { success: true };
      } catch (err: any) {
        return { success: false, error: toUserMessage(err, "Failed to configure business workspace.") };
      }
    },

    // Secure Login Online
    loginOnline: async (emailOrPhone, password) => {
      if (!password) return { success: false, error: "Enter your password." };
      try {
        const supabase = getSupabase();
        await settleSignOut();
        const { data, error } = await supabase.auth.signInWithPassword({
          email: emailOrPhone.trim().toLowerCase(),
          password
        });

        if (error) {
          const isUnconfirmed = error.message.toLowerCase().includes("email not confirmed") || 
                              error.message.toLowerCase().includes("email confirmation");
          return { 
            success: false, 
            error: toUserMessage(error, "Failed to log in. Please try again."), 
            emailConfirmRequired: isUnconfirmed 
          };
        }

        // Website customers share Supabase Auth but have nothing to do in the staff app.
        if (data.user.user_metadata?.account_type === "customer") {
          await supabase.auth.signOut();
          return { success: false, error: "This is a customer account. Sign in on the shop's website instead." };
        }

        // Always load fresh: the email may have just been verified or an invitation finished.
        await get().hydrateAuthSessionData(data.user, true);

        useNotificationStore.getState().showToast(
          "Welcome back",
          `Signed in as ${data.user.email}.`,
          undefined,
          "success"
        );

        return { success: true };
      } catch (err: any) {
        const isUnconfirmed = err.message?.toLowerCase().includes("email not confirmed") || 
                            err.message?.toLowerCase().includes("email confirmation");
        return { 
          success: false, 
          error: toUserMessage(err, "Invalid email or password credentials."),
          emailConfirmRequired: isUnconfirmed
        };
      }
    },

    // Invite User
    inviteUser: async (name, email, phone, role, optionalMessage) => {
      try {
        const supabase = getSupabase();
        const bizId = get().currentBusinessId;
        const currentUser = get().currentUser;

        if (!bizId || !currentUser) {
          throw new Error("Open a business before inviting staff.");
        }

        // The database makes the 8-letter code and keeps only its fingerprint; the code comes
        // back once, for the email. Inviting the same email again replaces the old code.
        const { data: made, error } = await supabase.rpc("create_invitation", {
          p_business_id: bizId,
          p_name: name.trim(),
          p_email: email.trim(),
          p_phone: phone.trim() ? formatToE164(phone) : null,
          p_role: role
        });
        if (error) throw error;
        const inviteCode: string = made.code;
        const invite = { id: made.id as string };

        // Dispatch invitation email using EmailService Edge Function
        const businessName = useBusinessStore.getState().businesses.find(b => b.id === bizId)?.name || "Denso";
        try {
          await EmailService.sendInvitation(
            email.trim(),
            inviteCode,
            name.trim(),
            businessName,
            role,
            optionalMessage
          );
        } catch (err: any) {
          console.error("EmailService invitation dispatch failed:", err);
          // Delete the invitation from database so we don't have dangling records
          await supabase.from("invitations").delete().eq("id", invite.id);
          throw new Error(toUserMessage(err, "The invitation email could not be sent, so the invitation was cancelled."));
        }

        // Hydrate invitations in store
        const { data: invites } = await supabase.from("invitations").select("*").eq("business_id", bizId);
        if (invites) {
          set({
            invitations: invites.map(i => ({
              id: i.id,
              businessId: i.business_id,
              name: i.name,
              email: i.email || "",
              phone: i.phone || "",
              role: i.role,
              // Only the fingerprint is stored: the code itself was in the email.
              invitationToken: "",
              expiresAt: i.expires_at,
              status: i.status,
              invitedBy: i.invited_by || ""
            }))
          });
        }

        useNotificationStore.getState().showToast(
          "Invitation sent",
          `Code ${inviteCode.slice(0, 4)}-${inviteCode.slice(4)} sent to ${email}.`,
          undefined,
          "success"
        );

        const made_ = get().invitations.find((i) => i.id === invite.id);
        return { success: true, invitation: made_ ? { ...made_, invitationToken: inviteCode } : undefined };
      } catch (err: any) {
        return { success: false, error: toUserMessage(err, "Failed to issue invitation.") };
      }
    },

    loadPermissionsFromDatabase: async () => {
      const activeBizId = useBusinessStore.getState().activeBusinessId;
      if (!activeBizId) {
        set({ dbPermissions: [], myPermissions: null });
        return;
      }
      try {
        const supabase = getSupabase();
        const bizUuid = toUuid(activeBizId);
        const [rows, mine] = await Promise.all([
          supabase.from("role_permissions").select("*").eq("business_id", bizUuid),
          supabase.rpc("my_permissions", { p_business_id: bizUuid }),
        ]);
        if (rows.error) throw rows.error;
        if (mine.error) console.warn("Could not load my permissions:", mine.error.message);
        const me = !mine.error && Array.isArray(mine.data) ? mine.data[0] : null;

        // Force react components to re-render by changing currentEmployee reference
        const currentEmp = get().currentEmployee;
        set({
          dbPermissions: rows.data || [],
          myPermissions: me
            ? { role: String(me.member_role), fullAccess: !!me.full_access, codes: (me.codes as string[]) ?? [] }
            : null,
          currentEmployee: currentEmp ? { ...currentEmp } : null
        });
      } catch (err) {
        console.error("Failed to load permissions from database:", err);
      }
    },

    saveRolePermissions: async (role, permissions) => {
      const activeBizId = useBusinessStore.getState().activeBusinessId;
      if (!activeBizId) return;

      const supabase = getSupabase();
      try {
        const bizUuid = toUuid(activeBizId);

        // Delete existing permissions for this business and role
        const { error: delErr } = await supabase
          .from("role_permissions")
          .delete()
          .eq("business_id", bizUuid)
          .eq("role", role);

        if (delErr) throw delErr;

        // Insert records for all system permissions to explicitly define true/false state
        const payload = ALL_PERMISSIONS.map(p => ({
          business_id: bizUuid,
          role: role,
          permission: p.code,
          granted: permissions.includes(p.code)
        }));

        const { error: insErr } = await supabase
          .from("role_permissions")
          .insert(payload);

        if (insErr) throw insErr;

        // Trigger local refetch to keep state updated instantly
        await get().loadPermissionsFromDatabase();

        useNotificationStore.getState().showToast(
          "Permissions saved",
          `Permissions for ${role} saved.`,
          undefined,
          "success"
        );
      } catch (err: any) {
        console.error("Failed to save role permissions:", err);
        useNotificationStore.getState().showToast(
          "Error",
          toUserMessage(err, "Failed to save permissions to database."),
          undefined,
          "error"
        );
      }
    },

    // Switch Active Business Workspace
    switchBusiness: async (businessId) => {
      const user = get().currentUser;
      if (!user || get().switchingBusinessId) return false;
      if (businessId === get().currentBusinessId) {
        markBranchChosen(businessId, user.id);
        return true;
      }

      // The server says whether this person is in that business now; the app's list can be old
      // (removed a minute ago on another device). Every table checks membership again anyway.
      set({ switchingBusinessId: businessId });
      try {
        const confirmed = await openWorkspace(businessId);
        if (confirmed === null) {
          // An older database without open_workspace: the membership list loaded at sign-in.
          const known = get().memberships.some((m) => m.businessId === businessId && m.status === "Active");
          if (!known) throw new Error("You are not a member of this business.");
        }
        // Leave nothing of the last business on screen: its team and invitations go now; the
        // branch-change listeners reset every other store and the session reload brings the role.
        set({ employees: [], invitations: [] });
        useBusinessStore.getState().setActiveBusinessId(businessId);
        markBranchChosen(businessId, user.id);
        return true;
      } catch (err) {
        useNotificationStore.getState().showToast(
          "Couldn't open that business",
          toUserMessage(err, "You are not a member of this business."),
          undefined,
          "error"
        );
        // The list was out of date: reload it so the business disappears from the switcher.
        get().refreshSession().catch(console.error);
        return false;
      } finally {
        set({ switchingBusinessId: null });
      }
    },

    leaveBusiness: async (businessId) => {
      await leaveBusinessRpc(businessId);
      const name = useBusinessStore.getState().businesses.find((b) => b.id === businessId)?.name || "the business";
      useNotificationStore.getState().showToast("You left " + name, "Your account and other businesses are unchanged.", undefined, "success");
      if (businessId === get().currentBusinessId) {
        localStorage.removeItem("kkm_current_business_id_v2");
        clearBranchChoice();
      }
      await get().refreshSession();
    },

    reloadTeam: async () => {
      const bizId = get().currentBusinessId;
      if (!bizId) return;
      const [team, invites] = await Promise.all([fetchTeam(bizId), fetchInvitations(bizId)]);
      // Switched business while this was loading: these rows belong to the last one.
      if (bizId !== get().currentBusinessId) return;
      if (invites) set({ invitations: invites });
      if (team === null) {
        await get().refreshSession();
        return;
      }
      set((state) => ({ employees: team, currentEmployee: withBusinessRecord(state.currentEmployee, team) }));
    },

    saveTeamMember: async (userId, changes) => {
      const bizId = get().currentBusinessId;
      if (!bizId) throw new Error("Choose a business first.");
      const saved = await saveTeamMemberRpc(bizId, userId, changes);
      if (saved === null) {
        // An older database (no save_team_member): the old call, which saves name, phone,
        // picture and role only. The page reloads the team afterwards.
        const { error } = await getSupabase().rpc("update_team_member", {
          p_business_id: toUuid(bizId),
          p_user_id: toUuid(userId),
          p_name: changes.name ?? null,
          p_phone: changes.phone ? formatToE164(changes.phone) : null,
          p_avatar: changes.avatar || null,
          p_role: changes.role || null,
        });
        if (error && error.code !== MISSING_FUNCTION) throw error;
        await get().refreshSession();
        const after = get().employees.find((e) => e.id === userId);
        if (!after) throw new Error("Saved, but the team couldn't be reloaded. Pull to refresh.");
        return after;
      }
      // Business switched while saving: the save stands, but this screen shows another team now.
      if (bizId !== get().currentBusinessId) return saved;
      set((state) => {
        const employees = state.employees.some((e) => e.id === userId)
          ? state.employees.map((e) => (e.id === userId ? { ...e, ...saved, activeShiftId: e.activeShiftId } : e))
          : [...state.employees, saved];
        const isMe = state.currentEmployee?.id === userId;
        return {
          employees,
          currentEmployee: isMe ? withBusinessRecord(state.currentEmployee, [saved]) : state.currentEmployee,
          // My own name, phone and picture are my account's too.
          currentUser: isMe && state.currentUser
            ? { ...state.currentUser, name: saved.name, phone: saved.phone, avatar: saved.avatar }
            : state.currentUser,
        };
      });
      return saved;
    },

    // Revoke Invitation
    revokeInvitation: async (id) => {
      {
        const supabase = getSupabase();
        // Server deletes the invitation and the sign-up made for it (if that account has nothing else).
        const { error } = await supabase.rpc("revoke_invitation", { p_invitation_id: id });

        if (error) throw error;

        // Refresh
        const bizId = get().currentBusinessId;
        if (bizId) {
          const invites = await fetchInvitations(bizId);
          if (invites) set({ invitations: invites });
        }

        useNotificationStore.getState().showToast(
          "Invitation revoked",
          "Staff invitation cancelled and removed.",
          undefined,
          "info"
        );
      }
    },

    // Reloads the open shift from the database. The database is the only truth, so
    // a clock-in or clock-out on any other device or session shows up here too.
    restoreActiveShift: async () => {
      const emp = get().currentEmployee;
      const businessId = useBusinessStore.getState().activeBusinessId;
      if (!emp || !businessId) return;
      try {
        const activeShift = await SupabaseService.fetchActiveShift(businessId, emp.id);
        const current = get().currentEmployee;
        if (!current || current.id !== emp.id) return;
        set({
          activeShift,
          currentEmployee: { ...current, activeShiftId: activeShift?.id || null },
        });
      } catch (err) {
        console.error("Failed to restore active shift:", err);
      }
    },

    punchIn: async () => {
      const emp = get().currentEmployee;
      const businessId = useBusinessStore.getState().activeBusinessId;
      if (!emp || !businessId) return false;

      try {
        // Another device may already have clocked this person in: join that shift.
        const existing = await SupabaseService.fetchActiveShift(businessId, emp.id);
        if (existing) {
          set({ activeShift: existing, currentEmployee: { ...emp, activeShiftId: existing.id } });
          return true;
        }

        let newShift: Shift;
        try {
          newShift = await SupabaseService.createShift({
            businessId,
            employeeId: emp.id,
            startTime: new Date().toISOString(),
          });
        } catch (err: any) {
          // Two devices clocked in at the same moment; the database keeps one open shift.
          if (err?.code !== "23505") throw err;
          const winner = await SupabaseService.fetchActiveShift(businessId, emp.id);
          if (!winner) throw err;
          set({ activeShift: winner, currentEmployee: { ...emp, activeShiftId: winner.id } });
          return true;
        }

        set({
          activeShift: newShift,
          shifts: [...get().shifts, newShift],
          currentEmployee: { ...emp, activeShiftId: newShift.id }
        });

        useNotificationStore.getState().showToast("Clocked in", `Shift started at ${new Date().toLocaleTimeString()}.`, undefined, "success");

        NotificationService.createNotification(
          "Custom Notification",
          { message: `${emp.name} clocked in at ${new Date().toLocaleTimeString()}` },
          { title: `Shift Started: ${emp.name}`, role: "Owner", priority: "medium" }
        );
        return true;
      } catch (err) {
        console.error("punchIn error:", err);
        useNotificationStore.getState().showToast("Clock in failed", toUserMessage(err, "Could not clock you in. Please try again."), undefined, "error");
        return false;
      }
    },

    punchOut: async () => {
      const shift = get().activeShift;
      const emp = get().currentEmployee;
      const businessId = useBusinessStore.getState().activeBusinessId;
      if (!emp || !businessId) return false;

      try {
        // Closes every open shift for this person, including ones opened on other
        // devices; the realtime watch then clears the clock bar on those devices.
        await SupabaseService.closeOpenShifts(businessId, emp.id);
        const endTime = new Date().toISOString();
        set({
          activeShift: null,
          shifts: shift
            ? get().shifts.map((s) => (s.id === shift.id ? { ...s, endTime, status: "Closed" as const } : s))
            : get().shifts,
          currentEmployee: { ...emp, activeShiftId: null }
        });
        return true;
      } catch (err) {
        console.error("punchOut error:", err);
        useNotificationStore.getState().showToast("Clock out failed", toUserMessage(err, "Could not clock you out. Please try again."), undefined, "error");
        return false;
      }
    },

    toggleTask: (taskId) => {
      const emp = get().currentEmployee;
      if (!emp) return;
      const updatedTasks = emp.tasks.map((t) =>
        t.id === taskId ? { ...t, completed: !t.completed } : t
      );
      set({ currentEmployee: { ...emp, tasks: updatedTasks } });
    },

    updateEmployeePin: (employeeId, newPin) => {
    },

    addShiftSale: (finalTotal) => {
      const currentShift = get().activeShift;
      if (!currentShift) return;

      const updatedShift: Shift = {
        ...currentShift,
        salesCount: currentShift.salesCount + 1,
        salesTotal: currentShift.salesTotal + finalTotal,
      };

      // Display only. The database counts the sale when it is saved
      // (fn_process_completed_transaction). Writing this copy back would count it
      // twice and could reopen a shift another device already closed.
      set({
        activeShift: updatedShift,
        shifts: get().shifts.map((s) => (s.id === currentShift.id ? updatedShift : s)),
      });
    },

    createWorker: (worker) => {
      // Workers are invited via inviteUser
    },

    deleteWorker: async (id) => {
      // Terminate membership
      const supabase = getSupabase();
      const bizId = get().currentBusinessId;
      if (bizId) {
        const { data, error } = await supabase
          .from("business_memberships")
          .delete()
          .eq("business_id", bizId)
          .eq("user_id", id)
          .select("id");
        if (error) throw error;
        if (!data?.length) throw new Error("You don't have permission to remove this person.");
        // Their record here is closed by the database; their account and other businesses stay.
        set((state) => ({ employees: state.employees.filter((e) => e.id !== id) }));
        get().reloadTeam().catch(console.error);
      }
    },

    setupNewWorkerPin: (emailOrPhone, pin) => {
      return { success: false, error: "PINs are no longer used. Sign in with your email and password." };
    },

    // My Profile (and older callers): name, phone, picture and role through saveTeamMember.
    updateProfile: async (id, updates) => {
      await get().saveTeamMember(id, {
        name: updates.name,
        phone: formatToE164(updates.phone),
        ...(updates.avatar ? { avatar: updates.avatar } : {}),
        ...(updates.role ? { role: updates.role } : {}),
      });
    },

    setEmployees: (employees) => {},

    sendPasswordResetOtp: async (email: string) => AuthOtpService.sendPasswordResetCode(email),

    verifyPasswordResetOtp: async (email: string, code: string) =>
      AuthOtpService.verifyPasswordResetCode(email, code.trim()),

    // Signed-in users change their own password. Recovery requires the emailed code.
    updatePassword: async (password: string, recovery?: { email: string; code: string }) => {
      try {
        if (recovery) {
          const res = await AuthOtpService.resetPassword(recovery.email, recovery.code.trim(), password);
          if (!res.success) return res;
        } else {
          const { error } = await getSupabase().auth.updateUser({ password });
          if (error) throw error;
        }

        useNotificationStore.getState().showToast(
          "Password updated",
          "Password changed.",
          undefined,
          "success"
        );

        return { success: true };
      } catch (err: any) {
        console.error("updatePassword error:", err);
        return { success: false, error: toUserMessage(err, "Failed to update password.") };
      }
    },

    updateEmailDuringVerification: async (newEmail: string) => {
      try {
        const supabase = getSupabase();
        const currentUser = get().currentUser;
        if (!currentUser) {
          throw new Error("You must be logged in to update your email.");
        }

        // 1. Update email in Supabase Auth
        const { error: authErr } = await supabase.auth.updateUser({
          email: newEmail.trim()
        });
        if (authErr) throw authErr;

        // 2. Update email in public.users table
        const { error: dbErr } = await supabase
          .from("users")
          .update({ email: newEmail.trim() })
          .eq("id", currentUser.id);
        if (dbErr) throw dbErr;

        // 3. Send a verification code to the new address
        const otpRes = await AuthOtpService.sendSignupCode(newEmail.trim(), currentUser.name);
        if (!otpRes.success) return otpRes;

        // Update current user state email
        set({
          currentUser: {
            ...currentUser,
            email: newEmail.trim()
          }
        });

        useNotificationStore.getState().showToast(
          "Email updated",
          `Code sent to ${newEmail}.`,
          undefined,
          "success"
        );

        return { success: true };
      } catch (err: any) {
        console.error("updateEmailDuringVerification error:", err);
        return { success: false, error: toUserMessage(err, "Failed to change verification email.") };
      }
    }
  };
});

// A branch switch is a full change: whatever started it (menu, Branches screen, a new
// branch), reload who this person is there (role, team, notifications, presence).
// Skipped while a sign-in reload is running, since that reload is what set the branch.
setTimeout(() => {
  onBranchChange((businessId) => {
    const auth = useAuthStore.getState();
    if (!businessId || !auth.currentUser || auth.isHydrating) return;
    auth.refreshSession().catch(console.error);
  });
}, 0);
