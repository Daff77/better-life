export * from "./journalDbTypes";
export {
  isNativeEncryptedJournalSupported,
  getOrOpenEncryptedJournalDb,
  closeEncryptedJournalDb,
  setEncryptedJournalDbOverrideForTests,
  resetEncryptedJournalDbForTests,
} from "./journalDb.native";
