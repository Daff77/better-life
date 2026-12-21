import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Module from "node:module";
import { ageOn, isRecipeEligible } from "@better-life/shared";
import {
  daysInBirthMonth,
  formatBirthDateId,
  validateBirthDate,
} from "../birthDate";
import { calculatePersonalizedPlan } from "../nutritionDomain";
import { accountStorageKeyFor } from "../accountScope";

const MOBILE_ROOT = path.resolve(__dirname, "../..");

function createMockLocalStorage() {
  const values = new Map<string, string>();
  return {
    values,
    storage: {
      get length() {
        return values.size;
      },
      key: (idx: number) => Array.from(values.keys())[idx] ?? null,
      getItem: (k: string) => values.get(k) ?? null,
      setItem: (k: string, v: string) => {
        values.set(k, v);
      },
      removeItem: (k: string) => {
        values.delete(k);
      },
    },
  };
}

describe("Profile Settings Audit, Birth Date, Food Preferences & Account Deletion", () => {
  it("validates birthDate directly including Feb 29 leap-year rules and day-before-birthday age precision", () => {
    const refDate = new Date(2026, 11, 21, 12, 0, 0); // 21 Dec 2026

    // Feb 29 on leap year 2000 is valid
    assert.equal(daysInBirthMonth("February", 2000), 29);
    assert.equal(daysInBirthMonth("February", 2001), 28);

    const validLeap = validateBirthDate({ day: 29, month: "February", year: 2000 }, refDate);
    assert.equal(validLeap.valid, true);
    if (validLeap.valid) {
      assert.equal(validLeap.dateKey, "2000-02-29");
      assert.equal(validLeap.age, 26);
    }

    // Feb 29 on non-leap year 2001 is rejected cleanly with explanation
    const invalidLeap = validateBirthDate({ day: 29, month: "February", year: 2001 }, refDate);
    assert.equal(invalidLeap.valid, false);
    if (!invalidLeap.valid) {
      assert.match(invalidLeap.error, /29 Februari 2001/);
    }

    // Day before birthday vs on birthday
    const bday = { day: 22, month: "December", year: 2000 };
    const before = validateBirthDate(bday, new Date(2026, 11, 21, 12, 0, 0));
    const onDay = validateBirthDate(bday, new Date(2026, 11, 22, 12, 0, 0));
    assert.equal(before.valid, true);
    assert.equal(onDay.valid, true);
    if (before.valid && onDay.valid) {
      assert.equal(before.age, 25);
      assert.equal(onDay.age, 26);
    }
    assert.equal(ageOn(bday, new Date(2026, 11, 21, 12, 0, 0)), 25);
    assert.equal(ageOn(bday, new Date(2026, 11, 22, 12, 0, 0)), 26);

    // Age bounds (< 14 rejected)
    const tooYoung = validateBirthDate({ day: 1, month: "January", year: 2016 }, refDate);
    assert.equal(tooYoung.valid, false);

    assert.equal(formatBirthDateId({ day: 29, month: "February", year: 2000 }), "29 Februari 2000");
  });

  it("keeps targetCalories unchanged when only targetWeight changes and preserves body metrics during food preference updates", async () => {
    const { values, storage } = createMockLocalStorage();
    const originalWindow = (globalThis as any).window;
    (globalThis as any).window = { localStorage: storage };

    const loader = Module as unknown as { _load: (name: string, ...args: unknown[]) => unknown };
    const originalLoad = loader._load;
    const moduleMock = mock.method(loader, "_load", function (this: unknown, name: string, ...args: unknown[]) {
      if (name === "react-native") return { Platform: { OS: "web" }, Alert: { alert: () => {} } };
      if (name === "expo-constants") return { __esModule: true, default: {} };
      return originalLoad.apply(this, [name, ...args]);
    });

    const personalizationBodies: any[] = [];
    const fetchMock = mock.method(globalThis, "fetch", async (urlInput: any, init?: RequestInit) => {
      const url = String(urlInput);
      if (url.endsWith("/profile/personalization") && init?.method === "PUT") {
        personalizationBodies.push(JSON.parse(String(init.body)));
        return {
          ok: true,
          status: 200,
          json: async () => ({ message: "ok", profile: personalizationBodies[personalizationBodies.length - 1] }),
        } as Response;
      }
      return { ok: true, status: 200, json: async () => ({}) } as Response;
    });

    try {
      const { sessionStorage } = require("../sessionStorage");
      const { activateAccount } = require("../accountLifecycle");
      const { useOnboardingStore } = require("../../stores/useOnboardingStore");

      await sessionStorage.saveSession({
        user: { id: "u-pref-1", name: "Rani", email: "rani@example.com" },
        isAuthenticated: true,
        onboardingCompleted: true,
        token: "cookie-session",
      });
      await activateAccount("rani@example.com");

      const baseSave = await useOnboardingStore.getState().savePersonalization({
        goal: "Lose weight",
        weight: 68,
        targetWeight: 62,
        height: 165,
        gender: "Female",
        birthDate: { day: 29, month: "February", year: 2000 },
        dietType: "Omnivore",
        allergies: [],
      });
      assert.equal(baseSave.success, true);
      const baseCalories = baseSave.metrics!.targetCalories;

      // Changing only targetWeight does not alter targetCalories
      const targetWeightOnlySave = await useOnboardingStore.getState().savePersonalization({
        targetWeight: 56,
      });
      assert.equal(targetWeightOnlySave.success, true);
      assert.equal(targetWeightOnlySave.metrics!.targetCalories, baseCalories);
      assert.equal(targetWeightOnlySave.metrics!.targetWeight, 56);

      // Direct preview calculation matches stored plan
      const directPreview = calculatePersonalizedPlan({
        goal: "Lose weight",
        weight: 68,
        height: 165,
        gender: "Female",
        birthDate: { day: 29, month: "February", year: 2000 },
      });
      assert.equal(directPreview.targetCalories, baseCalories);

      // Updating food preferences preserves weight, targetWeight, height, birthDate, goal, and targetCalories
      const foodPrefSave = await useOnboardingStore.getState().savePersonalization({
        dietType: "Vegetarian",
        cookingSkill: "High",
        allergies: ["Lactose", "santan"],
      });
      assert.equal(foodPrefSave.success, true);
      assert.equal(foodPrefSave.metrics!.weight, 68);
      assert.equal(foodPrefSave.metrics!.targetWeight, 56);
      assert.equal(foodPrefSave.metrics!.height, 165);
      assert.equal(foodPrefSave.metrics!.goal, "Lose weight");
      assert.equal(foodPrefSave.metrics!.targetCalories, baseCalories);
      assert.deepEqual(foodPrefSave.metrics!.birthDate, { day: 29, month: "February", year: 2000 });
      assert.equal(foodPrefSave.metrics!.dietType, "Vegetarian");
      assert.deepEqual(foodPrefSave.metrics!.allergies, ["Lactose", "santan"]);

      // Recipe eligibility filters out avoided ingredient "santan" and meat
      assert.equal(
        isRecipeEligible(
          {
            id: "r-rendang",
            title: "Rendang Tempe Santan",
            category: "Lunch",
            calories: 350,
            ingredients: [{ name: "Tempe", amount: "100g" }, { name: "Santan", amount: "100ml" }],
          },
          { dietaryRestrictions: ["Vegetarian"], allergies: ["Lactose", "santan"] }
        ),
        false
      );
      assert.equal(
        isRecipeEligible(
          {
            id: "r-gado",
            title: "Gado-gado Kukus",
            category: "Lunch",
            calories: 360,
            ingredients: [{ name: "Tahu", amount: "100g" }, { name: "Bayam", amount: "80g" }],
          },
          { dietaryRestrictions: ["Vegetarian"], allergies: ["Lactose", "santan"] }
        ),
        true
      );
      assert.ok(values.size > 0);
    } finally {
      fetchMock.mock.restore();
      moduleMock.mock.restore();
      (globalThis as any).window = originalWindow;
    }
  });

  it("protects local account data when deletion re-auth fails, then wipes all scoped data on confirmed deletion", async () => {
    const { values, storage } = createMockLocalStorage();
    const originalWindow = (globalThis as any).window;
    (globalThis as any).window = { localStorage: storage };

    const loader = Module as unknown as { _load: (name: string, ...args: unknown[]) => unknown };
    const originalLoad = loader._load;
    const moduleMock = mock.method(loader, "_load", function (this: unknown, name: string, ...args: unknown[]) {
      if (name === "react-native") return { Platform: { OS: "web" }, Alert: { alert: () => {} } };
      if (name === "expo-constants") return { __esModule: true, default: {} };
      return originalLoad.apply(this, [name, ...args]);
    });

    let allowDelete = false;
    const fetchMock = mock.method(globalThis, "fetch", async (urlInput: any, init?: RequestInit) => {
      const url = String(urlInput);
      if (url.endsWith("/profile/me") && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body || "{}"));
        return {
          ok: true,
          status: 200,
          json: async () => ({
            user: {
              id: "u-del-1",
              name: body.name ?? "Sari Dewi",
              email: "sari.del@example.com",
              ...(body.photoUrl ? { photoUrl: body.photoUrl } : {}),
              hasPassword: true,
              googleLinked: false,
            },
          }),
        } as Response;
      }
      if (url.endsWith("/auth/account") && init?.method === "DELETE") {
        if (!allowDelete) {
          return {
            ok: false,
            status: 401,
            json: async () => ({
              code: "REAUTH_REQUIRED",
              message: "Masukkan kata sandi akun yang benar untuk menghapus akun secara permanen.",
            }),
          } as Response;
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            deleted: true,
            deletedAt: "2026-12-21T00:00:00.000Z",
            message: "Akun Better Life dan seluruh data pribadi Anda telah dihapus permanen.",
          }),
        } as Response;
      }
      return { ok: true, status: 200, json: async () => ({}) } as Response;
    });

    try {
      const { sessionStorage } = require("../sessionStorage");
      const { activateAccount } = require("../accountLifecycle");
      const { useAuthStore } = require("../../stores/useAuthStore");
      const { useJournalStore } = require("../../stores/useJournalStore");
      const { useReminderStore } = require("../../stores/useReminderStore");
      const { AccountBackupSchema } = require("../accountBackup");

      // Verify cookingTimerAlertEnabled survives backup schema validation
      const parsedBackup = AccountBackupSchema.safeParse({
        schemaVersion: 1,
        exportedAt: "2026-12-21T00:00:00.000Z",
        account: { email: "sari.del@example.com" },
        reminders: {
          ...useReminderStore.getState().getSnapshot(),
          cookingTimerAlertEnabled: false,
        },
      });
      assert.equal(parsedBackup.success, true);
      if (parsedBackup.success) {
        assert.equal(parsedBackup.data.reminders?.cookingTimerAlertEnabled, false);
      }

      const email = "sari.del@example.com";
      await sessionStorage.saveSession({
        user: { id: "u-del-1", name: "Sari Dewi", email, hasPassword: true, googleLinked: false },
        isAuthenticated: true,
        onboardingCompleted: true,
        token: "cookie-session",
      });
      await sessionStorage.saveAccountMeta({
        id: "u-del-1",
        name: "Sari Dewi",
        email,
        hasPassword: true,
        googleLinked: false,
        onboardingCompleted: true,
      });
      useAuthStore.setState({
        user: { id: "u-del-1", name: "Sari Dewi", email, hasPassword: true, googleLinked: false, isAuthenticated: true },
        isAuthenticated: true,
        onboardingCompleted: true,
        isLoading: false,
      });
      await activateAccount(email);

      const photoRes = await useAuthStore.getState().updateProfileIdentity({
        name: "Sari Updated",
        photoUrl: "https://cdn.example.com/avatar.jpg",
      });
      assert.equal(photoRes.success, true);
      assert.equal(useAuthStore.getState().user?.photoUrl, "https://cdn.example.com/avatar.jpg");

      await useJournalStore.getState().addEntry(
        {
          mealId: "m-del",
          title: "Bubur Ayam",
          category: "Breakfast",
          calories: 320,
          baseCalories: 320,
          quantity: 1,
          proteinGrams: 16,
          carbsGrams: 42,
          fatGrams: 9,
          fiberGrams: 2,
          estimatedCostIdr: 15000,
        },
        "2026-12-21"
      );

      // Wrong password must fail and retain session + journal
      allowDelete = false;
      const failedDelete = await useAuthStore.getState().deleteAccount({
        confirmation: "HAPUS AKUN",
        password: "wrong-password",
      });
      assert.equal(failedDelete.success, false);
      assert.equal(failedDelete.code, "REAUTH_REQUIRED");
      assert.equal(useAuthStore.getState().isAuthenticated, true);
      assert.ok(values.get(accountStorageKeyFor(email, "betterlife_journals_v1")));

      // Confirmed deletion wipes session, accountMeta, and all scoped keys
      allowDelete = true;
      const okDelete = await useAuthStore.getState().deleteAccount({
        confirmation: "HAPUS AKUN",
        password: "correct-password",
      });
      assert.equal(okDelete.success, true);
      assert.equal(useAuthStore.getState().isAuthenticated, false);
      assert.equal(useAuthStore.getState().user, null);
      assert.equal(await sessionStorage.getSession(), null);
      assert.equal(await sessionStorage.getAccountMeta(email), null);
      assert.equal(values.get(accountStorageKeyFor(email, "betterlife_journals_v1")), undefined);
      assert.equal(values.get(accountStorageKeyFor(email, "betterlife_personalization_v1")), undefined);
      assert.equal(values.get(accountStorageKeyFor(email, "betterlife_reminders_v1")), undefined);
    } finally {
      fetchMock.mock.restore();
      moduleMock.mock.restore();
      (globalThis as any).window = originalWindow;
    }
  });

  it("enforces static navigation, one-line settings labels, and safety wiring across Profile and Settings screens", () => {
    const readMobile = (relPath: string) => fs.readFileSync(path.join(MOBILE_ROOT, relPath), "utf8");

    const profileSrc = readMobile("app/(app)/(tabs)/profile.tsx");
    const coreSrc = readMobile("lib/i18n/slices/core.ts");
    const secondarySrc = readMobile("lib/i18n/slices/secondaryScreens.ts");
    assert.ok(profileSrc.includes('t("profile.settings")') && coreSrc.includes('"Pengaturan"'));
    assert.ok(profileSrc.includes('router.push("/(app)/settings"'));
    assert.ok(profileSrc.includes('t("profile.editDataAndTarget")') && coreSrc.includes('"Ubah data dan target"'));
    assert.ok(profileSrc.includes('t("profile.editPhoto")') && coreSrc.includes('"Ubah foto profil"'));
    assert.ok(profileSrc.includes('t("profile.targetWeightHint")') && coreSrc.includes("Berat sasaran dipakai untuk memantau progres. Mengubah angka ini saja tidak mengubah target kalori."));
    assert.ok(profileSrc.includes('t("profile.targetCurrent")') && profileSrc.includes('t("profile.targetNew")'));
    assert.ok(coreSrc.includes('"Target saat ini"') && coreSrc.includes('"Target baru"'));
    assert.ok(profileSrc.includes('/(app)/(tabs)/recipes?view=mine'));
    assert.ok(profileSrc.includes('/(app)/food-posts?view=mine'));
    assert.ok(profileSrc.includes('/(app)/community'));
    assert.ok(!profileSrc.includes('/(app)/articles'));

    const settingsSrc = readMobile("app/(app)/settings.tsx");
    const mainScreensSrc = readMobile("lib/i18n/slices/mainScreens.ts");
    assert.ok(settingsSrc.includes("useTranslation()"), "Settings screen must use useTranslation()");
    assert.ok(settingsSrc.includes("<Segmented"), "Settings screen must include a language Segmented control");
    for (const key of [
      "settings.language",
      "settings.foodPreferences",
      "settings.reminders",
      "settings.stepsAndDevices",
      "settings.accountAndData",
      "settings.moderation",
      "settings.help",
      "settings.logout",
    ]) {
      assert.ok(settingsSrc.includes(`t("${key}")`), `Missing settings i18n key: ${key}`);
      assert.ok(mainScreensSrc.includes(`"${key}"`), `Missing mainScreens translation key: ${key}`);
    }
    for (const label of [
      "Pola makan dan alergi",
      "Pengingat",
      "Langkah dan perangkat",
      "Akun dan data",
      "Moderasi laporan",
      "Bantuan",
      "Keluar akun",
    ]) {
      assert.ok(mainScreensSrc.includes(`"${label}"`), `Missing Indonesian settings label: ${label}`);
    }
    assert.ok(settingsSrc.includes("isModerator") && settingsSrc.includes('/(app)/moderation'), "Moderation row must be gated by isModerator");
    assert.ok(!/\b(subtitle|caption)=/.test(settingsSrc), "Settings list rows must remain one-line without subtitles");

    const foodPrefSrc = readMobile("app/(app)/food-preferences.tsx");
    assert.ok(foodPrefSrc.includes('t("foodPref.avoidedTitle")') && secondarySrc.includes('"Bahan yang dihindari"'));
    assert.ok(foodPrefSrc.includes("savePersonalization"));

    const remindersSrc = readMobile("app/(app)/reminders.tsx");
    assert.ok(remindersSrc.includes('t("reminders.cookingTimerTitle")') && secondarySrc.includes('"Timer memasak"'));
    assert.ok(remindersSrc.includes("setCookingTimerAlertEnabled"));

    const stepsSrc = readMobile("app/(app)/steps.tsx");
    assert.ok(stepsSrc.includes('t("steps.sourceTitle")') && secondarySrc.includes('"Sumber langkah"'));
    assert.ok(stepsSrc.includes('t("steps.permStatusTitle")') && secondarySrc.includes('"Status izin aktivitas"'));
    assert.ok(stepsSrc.includes("Linking.openSettings"));

    const accountDataSrc = readMobile("app/(app)/account-data.tsx");
    assert.ok(accountDataSrc.includes('t("accountData.clearJournal")') && secondarySrc.includes('"Kosongkan jurnal"'));
    assert.ok(accountDataSrc.includes('t("accountData.deleteBtn")') && secondarySrc.includes('"Hapus akun"'));
    assert.ok(accountDataSrc.includes('t("accountData.privacyTitle")') && secondarySrc.includes('"Privasi & keamanan akun"'));
    assert.ok(accountDataSrc.includes('t("accountData.backupTitle")') && secondarySrc.includes('"Ekspor & pulihkan data"'));
    assert.ok(accountDataSrc.includes("policy.deletedData") && accountDataSrc.includes("policy.retainedData"));

    const helpSrc = readMobile("app/(app)/help.tsx");
    assert.ok(helpSrc.includes("support@betterlife.id"));
    assert.ok(helpSrc.includes("Daffa Danendra Fairuzza"));
    assert.ok(!helpSrc.includes("Kelompok 4") && !helpSrc.includes("UNESA"));
    assert.ok(!mainScreensSrc.includes("Kelompok 4") && !mainScreensSrc.includes("UNESA"));
    assert.ok(helpSrc.includes("help.appVersion") && mainScreensSrc.includes("Versi aplikasi"));
    assert.ok(helpSrc.includes("/hapus-akun"));
    assert.ok(helpSrc.includes("Linking.openURL(publicDeletionUrl)"));
    assert.ok(!helpSrc.includes('router.push("/hapus-akun"'));
  });
});
