import { runTransaction, type DocumentReference } from 'firebase/firestore'

import { applyRecurringChange, type RecurringChange } from './recurring'
import type { ExpenseWriteInput, PersonalInput } from './types'

// Read the existing scope's settings so two devices cannot overwrite each other's exceptions.
// Replacing just this field also lets us remove a rule that never had a payment.
export function saveRecurring<T extends ExpenseWriteInput | PersonalInput>(
  settings: DocumentReference, change: RecurringChange<T>, assertSession: () => void,
) {
  assertSession()
  return runTransaction(settings.firestore, async tx => {
    assertSession()
    const snapshot = await tx.get(settings)
    assertSession()
    const recurring = applyRecurringChange(snapshot.data()?.recurring, change)
    tx.set(settings, { recurring }, { mergeFields: ['recurring'] })
  })
}
