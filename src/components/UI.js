import React, { useState, forwardRef } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Modal, FlatList, Platform, Image, Alert, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DrawerActions, useNavigation } from '@react-navigation/native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { colors, spacing, radius, type } from '../theme';
import { useApp } from '../context/AppContext';
import { generatePartyPdf, previewPartyPdf, sharePartyPdf, downloadPartyPdf } from '../utils/orderPdf';

export function Card({ children, style, onLayout }) {
  return (
    <View style={[styles.card, style]} onLayout={onLayout}>
      {children}
    </View>
  );
}

// Opens the side drawer menu regardless of how deep this screen is
// nested in its stack (DrawerActions bubbles up to the drawer).
export function ScreenHeader({ title, right }) {
  const navigation = useNavigation();
  return (
    <View style={styles.screenHeader}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <TouchableOpacity
          onPress={() => navigation.dispatch(DrawerActions.openDrawer())}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={styles.menuButton}
        >
          <Text style={styles.menuIcon}>{'☰'}</Text>
        </TouchableOpacity>
        <Text style={type.h1}>{title}</Text>
      </View>
      {right}
    </View>
  );
}

export function PrimaryButton({ title, onPress, disabled }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.85}
      style={[styles.primaryBtn, disabled && { opacity: 0.5, shadowOpacity: 0, elevation: 0 }]}
    >
      <Text style={styles.primaryBtnText}>{title}</Text>
    </TouchableOpacity>
  );
}

export const LabeledInput = forwardRef(function LabeledInput(
  { label, value, onChangeText, keyboardType, placeholder, onSubmitEditing, returnKeyType, onFocus },
  ref
) {
  return (
    <View style={{ marginBottom: spacing.sm }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        ref={ref}
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType || 'default'}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        onSubmitEditing={onSubmitEditing}
        returnKeyType={returnKeyType}
        onFocus={onFocus}
        style={styles.input}
      />
    </View>
  );
});

// Compact "tap to pick from a searchable list" dropdown — used for things
// like the State field where a plain text input invites typos. `onAddNew`
// is optional — when given, an "+ Add new" row appears in the list (and
// as the empty-state action) for pickers where the option the trader
// needs might not exist yet (e.g. a customer).
export function SelectDropdown({ label, value, options, onChange, placeholder, onAddNew, addNewLabel }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const filtered = options.filter((o) => o.toLowerCase().includes(search.toLowerCase()));

  return (
    <View style={{ marginBottom: spacing.sm }}>
      <Text style={styles.label}>{label}</Text>
      <TouchableOpacity style={[styles.input, styles.selectTrigger]} onPress={() => setOpen(true)}>
        <Text style={{ flex: 1, fontSize: 14, color: value ? colors.text : colors.textMuted }} numberOfLines={1}>
          {value || placeholder || 'Select karein'}
        </Text>
        <Text style={{ color: colors.textMuted }}>{'▾'}</Text>
      </TouchableOpacity>

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
          <View style={styles.selectHeader}>
            <Text style={type.h1}>{label}</Text>
            <TouchableOpacity onPress={() => setOpen(false)}>
              <Text style={styles.selectDone}>Band karein</Text>
            </TouchableOpacity>
          </View>
          <View style={{ paddingHorizontal: spacing.lg }}>
            <LabeledInput label="Search" value={search} onChangeText={setSearch} placeholder="Dhundo" />
          </View>
          <FlatList
            data={filtered}
            keyExtractor={(item) => item}
            contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.lg }}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[styles.selectRow, item === value && styles.selectRowActive]}
                onPress={() => {
                  onChange(item);
                  setSearch('');
                  setOpen(false);
                }}
              >
                <Text style={type.body}>{item}</Text>
                {item === value ? <Text style={{ color: colors.success }}>{'✓'}</Text> : null}
              </TouchableOpacity>
            )}
            ListEmptyComponent={
              <Text style={{ color: colors.textMuted, textAlign: 'center', marginTop: spacing.md }}>
                Koi match nahi mila.
              </Text>
            }
            ListFooterComponent={
              onAddNew ? (
                <TouchableOpacity
                  style={{ marginTop: spacing.md }}
                  onPress={() => {
                    setSearch('');
                    setOpen(false);
                    onAddNew();
                  }}
                >
                  <Text style={{ color: colors.accent, fontSize: 14, fontWeight: '600' }}>
                    {addNewLabel || '+ Naya add karein'}
                  </Text>
                </TouchableOpacity>
              ) : null
            }
          />
        </SafeAreaView>
      </Modal>
    </View>
  );
}

function toIsoDate(d) {
  const tzOffsetMs = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tzOffsetMs).toISOString().slice(0, 10);
}

// Native calendar date picker — `value`/onChange use 'YYYY-MM-DD' strings
// (matching how dates are stored everywhere else in this app).
// `disabled` greys it out and blocks opening (e.g. "to" date before a
// "from" date is picked). `minimumDate` is a 'YYYY-MM-DD' string that
// blocks picking anything earlier (e.g. "to" can't be before "from").
export function DateField({ label, value, onChange, placeholder, disabled, minimumDate }) {
  const [show, setShow] = useState(false);
  const dateValue = value ? new Date(`${value}T00:00:00`) : new Date();

  return (
    <View style={{ marginBottom: spacing.sm }}>
      <Text style={styles.label}>{label}</Text>
      <TouchableOpacity
        style={[styles.input, styles.selectTrigger, disabled && { opacity: 0.5 }]}
        onPress={() => !disabled && setShow(true)}
        disabled={disabled}
      >
        <Text style={{ flex: 1, fontSize: 14, color: value ? colors.text : colors.textMuted }}>
          {value || placeholder || 'Date select karein'}
        </Text>
        <Text style={{ color: colors.textMuted }}>{'📅'}</Text>
      </TouchableOpacity>

      {show ? (
        <DateTimePicker
          value={dateValue}
          mode="date"
          minimumDate={minimumDate ? new Date(`${minimumDate}T00:00:00`) : undefined}
          display={Platform.OS === 'ios' ? 'inline' : 'default'}
          onChange={(event, selectedDate) => {
            setShow(false);
            if (event.type !== 'dismissed' && selectedDate) {
              onChange(toIsoDate(selectedDate));
            }
          }}
        />
      ) : null}
    </View>
  );
}

export function Pill({ text, tone }) {
  const toneStyles = {
    default: { bg: colors.border, fg: colors.textSecondary },
    warning: { bg: colors.warningBg, fg: colors.warning },
    success: { bg: colors.successBg, fg: colors.success },
    danger: { bg: colors.dangerBg, fg: colors.danger },
  }[tone || 'default'];
  return (
    <View style={[styles.pill, { backgroundColor: toneStyles.bg }]}>
      <Text style={{ fontSize: 11, color: toneStyles.fg, fontWeight: '600' }}>{text}</Text>
    </View>
  );
}

export function ChoiceChips({ options, value, onChange }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
      {options.map((opt) => {
        const active = opt === value;
        return (
          <TouchableOpacity
            key={opt}
            onPress={() => onChange(opt)}
            style={[
              styles.chip,
              {
                backgroundColor: active ? colors.accent : colors.card,
                borderColor: active ? colors.accent : colors.border,
              },
            ]}
          >
            <Text style={{ fontSize: 12, fontWeight: active ? '700' : '400', color: active ? '#fff' : colors.textSecondary }}>
              {opt}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// Same look as ChoiceChips, but any number of chips can be toggled on at
// once — `value` is an array of selected option strings, not one string.
export function MultiChoiceChips({ options, value, onToggle }) {
  const selected = value || [];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
      {options.map((opt) => {
        const active = selected.includes(opt);
        return (
          <TouchableOpacity
            key={opt}
            onPress={() => onToggle(opt)}
            style={[
              styles.chip,
              {
                backgroundColor: active ? colors.accent : colors.card,
                borderColor: active ? colors.accent : colors.border,
              },
            ]}
          >
            <Text style={{ fontSize: 12, fontWeight: active ? '700' : '400', color: active ? '#fff' : colors.textSecondary }}>
              {opt}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// Tappable phone number — opens the device's own dialer (tel: link), same
// as tapping a number anywhere else on Android/iOS. Renders nothing when
// there's no number, so call sites don't need their own "if mobile" guard.
export function CallButton({ phone, style }) {
  if (!phone) return null;
  return (
    <TouchableOpacity
      onPress={() => Linking.openURL(`tel:${phone}`)}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: 4 }, style]}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
    >
      <Text style={{ fontSize: 13 }}>{'📞'}</Text>
      <Text style={{ fontSize: 13, fontWeight: '600', color: colors.accent }}>{phone}</Text>
    </TouchableOpacity>
  );
}

export function StatBox({ label, value, valueColor, compact, style }) {
  return (
    <View style={[styles.statBox, compact && styles.statBoxCompact, style]}>
      <Text
        style={[styles.label, { textAlign: 'center', marginBottom: 2 }, compact && { fontSize: 10 }]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {label}
      </Text>
      <Text
        style={[
          styles.statValue,
          { textAlign: 'center' },
          compact && { fontSize: 14 },
          valueColor && { color: valueColor },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

// Lets staff attach a photo of the handwritten "dhaar" (weighing tally
// paper) instead of re-typing every scale reading — one final
// pieces+weight entry plus this photo as proof. `uploaded` is false
// while the photo is still a local-only uri waiting to sync.
export function DharaPhotoField({ uri, uploaded, onPick, onRetry, label }) {
  const { t } = useApp();
  const [viewerOpen, setViewerOpen] = useState(false);
  return (
    <View>
      <Text style={[type.label, { marginBottom: spacing.xs }]}>{label || t('field_dharaPhoto')}</Text>
      {uri ? (
        <View>
          <TouchableOpacity onPress={() => setViewerOpen(true)} activeOpacity={0.8}>
            <Image source={{ uri }} style={styles.dharaPhoto} resizeMode="cover" />
          </TouchableOpacity>
          {!uploaded ? (
            <TouchableOpacity onPress={onRetry} style={{ marginTop: 6 }}>
              <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '600' }}>
                {t('note_uploadPending')}
              </Text>
            </TouchableOpacity>
          ) : null}

          <Modal visible={viewerOpen} animationType="fade" transparent onRequestClose={() => setViewerOpen(false)}>
            <View style={styles.photoViewerBackdrop}>
              <TouchableOpacity
                style={styles.photoViewerClose}
                onPress={() => setViewerOpen(false)}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <Text style={{ color: '#fff', fontSize: 22, fontWeight: '700' }}>{'✕'}</Text>
              </TouchableOpacity>
              <Image source={{ uri }} style={styles.photoViewerImage} resizeMode="contain" />
            </View>
          </Modal>
        </View>
      ) : null}
      <TouchableOpacity onPress={onPick} style={{ marginTop: uri ? 8 : 0 }}>
        <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '600' }}>
          {uri ? t('btn_changePhoto') : t('btn_addPhoto')}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

// Same dhaar-photo idea as DharaPhotoField, but for more than one shot —
// a single dhaar sheet often needs several photos (front/back, multiple
// pages, or just a blurry retake) to be fully readable. `photos` is
// [{id, uri, uploaded}]; `onRetry` is called with the whole photo object
// so the caller can re-read its own uri.
export function MultiPhotoField({ photos, onPick, onRemove, onRetry, label }) {
  const { t } = useApp();
  const [viewerUri, setViewerUri] = useState(null);
  return (
    <View>
      <Text style={[type.label, { marginBottom: spacing.xs }]}>{label || t('field_dharaPhoto')}</Text>
      {photos.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.sm }}>
          {photos.map((p) => (
            <View key={p.id} style={{ width: 92 }}>
              <View style={{ position: 'relative' }}>
                <TouchableOpacity onPress={() => setViewerUri(p.uri)} activeOpacity={0.8}>
                  <Image source={{ uri: p.uri }} style={styles.multiPhotoThumb} resizeMode="cover" />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => onRemove(p.id)} style={styles.multiPhotoRemove}>
                  <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{'✕'}</Text>
                </TouchableOpacity>
              </View>
              {!p.uploaded ? (
                <TouchableOpacity onPress={() => onRetry(p)} style={{ marginTop: 4 }}>
                  <Text style={{ color: colors.accent, fontSize: 10, fontWeight: '600' }}>
                    {t('note_uploadPending')}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
      <TouchableOpacity onPress={onPick}>
        <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '600' }}>{`+ ${t('btn_addPhoto')}`}</Text>
      </TouchableOpacity>

      <Modal visible={!!viewerUri} animationType="fade" transparent onRequestClose={() => setViewerUri(null)}>
        <View style={styles.photoViewerBackdrop}>
          <TouchableOpacity
            style={styles.photoViewerClose}
            onPress={() => setViewerUri(null)}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Text style={{ color: '#fff', fontSize: 22, fontWeight: '700' }}>{'✕'}</Text>
          </TouchableOpacity>
          {viewerUri ? <Image source={{ uri: viewerUri }} style={styles.photoViewerImage} resizeMode="contain" /> : null}
        </View>
      </Modal>
    </View>
  );
}

// Export → Share/Download flow for a PDF (party receipt on Loading/
// Delivery weighing screens, or a farmer/customer ledger on Party
// History). Share and Download start disabled — they only turn on once
// Export has actually produced a file, so there's never a stale/wrong
// PDF being shared. `buildParams` is called fresh on each Export tap so
// the PDF always reflects the latest data. `generateFn` defaults to the
// per-order receipt builder; pass generateLedgerPdf for a ledger export.
export function PdfExportRow({ buildParams, generateFn }) {
  const { t } = useApp();
  const [exporting, setExporting] = useState(false);
  const [working, setWorking] = useState(null); // 'share' | 'download' | null
  const [file, setFile] = useState(null); // { uri, filename }

  const handleExport = async () => {
    setExporting(true);
    setFile(null);
    try {
      const result = await (generateFn || generatePartyPdf)(buildParams());
      setFile(result);
    } catch (e) {
      Alert.alert('Export nahi ho paya', e.message || 'Dobara try karein');
    } finally {
      setExporting(false);
    }
  };

  const handlePreview = async () => {
    setWorking('preview');
    try {
      await previewPartyPdf(file.uri);
    } catch (e) {
      Alert.alert('Preview nahi ho paya', e.message || 'Dobara try karein');
    } finally {
      setWorking(null);
    }
  };

  const handleShare = async () => {
    setWorking('share');
    try {
      await sharePartyPdf(file.uri, file.filename);
    } catch (e) {
      Alert.alert('Share nahi ho paya', e.message || 'Dobara try karein');
    } finally {
      setWorking(null);
    }
  };

  const handleDownload = async () => {
    setWorking('download');
    try {
      await downloadPartyPdf(file.uri, file.filename);
      Alert.alert(t('pdf_downloaded'), null, [
        { text: t('pdf_view'), onPress: handlePreview },
        { text: 'OK', style: 'cancel' },
      ]);
    } catch (e) {
      Alert.alert('Download nahi ho paya', e.message || 'Dobara try karein');
    } finally {
      setWorking(null);
    }
  };

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
      <TouchableOpacity
        onPress={handleExport}
        disabled={exporting}
        style={[styles.pdfBtn, { opacity: exporting ? 0.5 : 1 }]}
      >
        <Text style={styles.pdfBtnText}>{exporting ? t('pdf_exporting') : t('pdf_export')}</Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={handlePreview}
        disabled={!file || !!working}
        style={[styles.pdfBtn, { opacity: !file || !!working ? 0.4 : 1 }]}
      >
        <Text style={styles.pdfBtnText}>{t('pdf_preview')}</Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={handleShare}
        disabled={!file || !!working}
        style={[styles.pdfBtn, { opacity: !file || !!working ? 0.4 : 1 }]}
      >
        <Text style={styles.pdfBtnText}>{t('pdf_share')}</Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={handleDownload}
        disabled={!file || !!working}
        style={[styles.pdfBtn, { opacity: !file || !!working ? 0.4 : 1 }]}
      >
        <Text style={styles.pdfBtnText}>{t('pdf_download')}</Text>
      </TouchableOpacity>
    </View>
  );
}

export function EmptyState({ icon, text }) {
  return (
    <View style={styles.emptyState}>
      <Text style={styles.emptyIcon}>{icon || '📋'}</Text>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screenHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  menuButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.accentBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuIcon: { fontSize: 16, color: colors.accent },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  primaryBtn: {
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: 'center',
    shadowColor: colors.accent,
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  label: { fontSize: 12, color: colors.textMuted, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    color: colors.text,
    backgroundColor: colors.bg,
  },
  selectTrigger: { flexDirection: 'row', alignItems: 'center' },
  selectHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  selectDone: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  selectRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  selectRowActive: { backgroundColor: colors.accentBg, borderRadius: 8 },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    alignSelf: 'flex-start',
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  statBox: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
    padding: 10,
  },
  statBoxCompact: { paddingHorizontal: 4, paddingVertical: 8 },
  statValue: { fontSize: 16, fontWeight: '600', color: colors.text, marginTop: 2 },
  dharaPhoto: { width: '100%', height: 160, borderRadius: radius.md, backgroundColor: colors.bg },
  multiPhotoThumb: { width: 92, height: 92, borderRadius: radius.sm, backgroundColor: colors.bg },
  multiPhotoRemove: {
    position: 'absolute',
    top: -6,
    right: -6,
    backgroundColor: colors.danger,
    borderRadius: 10,
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoViewerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoViewerImage: { width: '100%', height: '80%' },
  photoViewerClose: {
    position: 'absolute',
    top: 48,
    right: 20,
    zIndex: 1,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 20,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pdfBtn: {
    flexGrow: 1,
    minWidth: 76,
    backgroundColor: colors.accentBg,
    borderRadius: radius.sm,
    paddingVertical: 10,
    alignItems: 'center',
  },
  pdfBtnText: { color: colors.accent, fontSize: 12, fontWeight: '700' },
  emptyState: { alignItems: 'center', paddingVertical: spacing.xl * 2, paddingHorizontal: spacing.xl },
  emptyIcon: { fontSize: 40, marginBottom: spacing.sm },
  emptyText: { fontSize: 14, color: colors.textMuted, textAlign: 'center', lineHeight: 20 },
});
