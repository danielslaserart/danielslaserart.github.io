const database = new Promise((resolve, reject) => {
  const request = indexedDB.open("dla-graphics-workshop", 1);
  request.onupgradeneeded = () => {
    const drafts = request.result.createObjectStore("drafts", { keyPath: ["owner", "id"] });
    drafts.createIndex("owner", "owner");
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function useDrafts(mode, operation) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("drafts", mode);
    const request = operation(transaction.objectStore("drafts"));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
    transaction.onerror = () => reject(transaction.error);
  });
}

export const listDrafts = owner => useDrafts("readonly", store => store.index("owner").getAll(owner));
export const putDraft = (owner, draft) => useDrafts("readwrite", store => store.put({ ...draft, owner }));
export const removeDraft = (owner, id) => useDrafts("readwrite", store => store.delete([owner, id]));
