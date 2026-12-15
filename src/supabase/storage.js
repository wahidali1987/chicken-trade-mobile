import * as FileSystem from 'expo-file-system/legacy';
import { decode } from 'base64-arraybuffer';
import { supabase } from './client';

// Shared by uploadDharaPhoto/uploadPaymentPhoto — both just need a local
// uri uploaded to some path in the same bucket.
//
// Deliberately NOT fetch(localUri).then(r => r.blob()) — React Native's
// Blob polyfill silently truncates/corrupts larger local files during
// that blob round-trip, which was producing photos that uploaded
// "successfully" but were unopenable (blank/black) once viewed back.
// Reading the file as base64 and decoding to an ArrayBuffer uploads the
// exact bytes instead.
async function uploadToDharaBucket(path, localUri) {
  const base64 = await FileSystem.readAsStringAsync(localUri, { encoding: FileSystem.EncodingType.Base64 });
  const { error } = await supabase.storage.from('dhaar-photos').upload(path, decode(base64), {
    contentType: 'image/jpeg',
    upsert: true,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('dhaar-photos').getPublicUrl(path);
  return data.publicUrl;
}

// One photo per farmer/customer line, proof of the handwritten "dhaar"
// (weighing tally) instead of re-typing every individual reading.
// Path is namespaced by trader so storage RLS can scope writes to the
// uploader's own tenant folder (see supabase/storage_dhaar_photos.sql).
export async function uploadDharaPhoto(traderId, orderId, side, lineIndex, localUri) {
  return uploadToDharaBucket(`${traderId}/${orderId}/${side}-${lineIndex}-${Date.now()}.jpg`, localUri);
}

// Proof-of-payment photo for a standalone ledger payment (Party History's
// "+ Payment add karein") — same bucket/RLS, just a `payments/` sub-path
// since it isn't tied to any order.
export async function uploadPaymentPhoto(traderId, partyType, partyId, paymentId, localUri) {
  return uploadToDharaBucket(`${traderId}/payments/${partyType}-${partyId}/${paymentId}.jpg`, localUri);
}
