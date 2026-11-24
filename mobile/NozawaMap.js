import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Camera, GeoJSONSource, ImageSource, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import pistes from '../ski-pistes.json';
import terrain from '../ski-terrain.json';
import { mapPoint, nozawaRoutes, reliefCorners } from './nozawa-map-data';

const routes = nozawaRoutes(pistes.nozawa);
const corners = reliefCorners(terrain.nozawa);
const reliefImage = require('./nozawa-relief.jpg');
const mapStyle = { version: 8, sources: {}, layers: [
  { id: 'snow', type: 'background', paint: { 'background-color': '#e4efea' } },
] };
const bounds = [...corners[3], ...corners[1]];
const padding = { top: 64, right: 14, bottom: 18, left: 14 };
const initialCamera = { bounds, padding };
const roundedLine = { 'line-cap': 'round', 'line-join': 'round' };

function MapButton({ label, onPress }) {
  return <Pressable accessibilityRole="button" style={styles.button} onPress={onPress}>
    <Text style={styles.buttonText}>{label}</Text>
  </Pressable>;
}

export default function NozawaMap({ snapshot, onClose, onChooseMeet }) {
  const camera = useRef(null);
  const [selectedId, setSelectedId] = useState(null);
  const member = snapshot.members.find(person => person.id === selectedId);
  const elapsed = member?.pos && Math.max(0, Math.floor((Date.now() - member.pos.t) / 1000));

  function selectMeetingPoint(event) {
    const { lngLat } = event.nativeEvent;
    if (Array.isArray(lngLat) && mapPoint({ lat: lngLat[1], lon: lngLat[0] })) {
      onChooseMeet(lngLat[1], lngLat[0]);
    }
  }

  return <SafeAreaView style={styles.screen}>
    <View style={styles.header}>
      <View style={styles.titleBlock}>
        <Text style={styles.title}>野澤溫泉</Text>
        <Text style={styles.subtitle} numberOfLines={1}>{snapshot.sample ? '示範團' : snapshot.title}</Text>
      </View>
      <MapButton label="返回雪團" onPress={onClose}/>
    </View>
    <View style={styles.mapFrame}>
      <Map style={styles.map} mapStyle={mapStyle} touchPitch={false} touchRotate={false}
        attribution={false} logo={false} onLongPress={selectMeetingPoint}>
        <Camera ref={camera} initialViewState={initialCamera} minZoom={11} maxZoom={19}/>
        <ImageSource id="nozawa-relief" url={reliefImage} coordinates={corners}>
          <Layer id="nozawa-terrain" type="raster" paint={{ 'raster-fade-duration': 0 }}/>
        </ImageSource>
        <GeoJSONSource id="nozawa-routes" data={routes}>
          <Layer id="route-outline" type="line" layout={roundedLine}
            paint={{ 'line-color': '#fff', 'line-width': 5 }}/>
          <Layer id="ski-runs" type="line" layout={roundedLine} filter={['==', ['get', 'lift'], false]}
            paint={{ 'line-color': ['get', 'color'], 'line-width': 3 }}/>
          <Layer id="ski-lifts" type="line" filter={['==', ['get', 'lift'], true]}
            paint={{ 'line-color': '#67509c', 'line-width': 2, 'line-dasharray': [2, 2] }}/>
        </GeoJSONSource>
        {snapshot.members.map(person => {
          const coordinate = mapPoint(person.pos);
          if (!coordinate) return null;
          const stale = Date.now() - person.pos.t > 120000;
          return <Marker key={person.id} lngLat={coordinate}>
            <Pressable onPress={() => setSelectedId(person.id)} accessibilityRole="button"
              style={[styles.marker, person.self && styles.self, stale && styles.stale]}>
              <Text style={styles.markerText} numberOfLines={1}>{person.self ? '我' : person.name}</Text>
            </Pressable>
          </Marker>;
        })}
        {mapPoint(snapshot.meet) && <Marker lngLat={mapPoint(snapshot.meet)}>
          <View style={[styles.marker, styles.meet]}><Text style={styles.markerText} numberOfLines={1}>集合 · {snapshot.meet.name}</Text></View>
        </Marker>}
      </Map>
      <View style={styles.controls}>
        <MapButton label="雪場全圖" onPress={() => camera.current?.fitBounds(bounds, { padding, duration: 300 })}/>
      </View>
    </View>
    <View style={styles.footer}>
      {snapshot.offline && <Text style={styles.subtitle}>連線中斷 · 顯示最後取得的位置</Text>}
      <Text style={styles.subtitle}>{member?.pos && Number.isFinite(elapsed)
        ? `${member.name} · ${elapsed < 60 ? elapsed + ' 秒' : Math.floor(elapsed / 60) + ' 分鐘'}前更新`
        : '長按地圖設定集合點'}</Text>
      <Text style={styles.credit}>© OpenStreetMap contributors · OpenSkiMap · 地形：國土地理院</Text>
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#eef5f1' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  titleBlock: { flex: 1 },
  title: { color: '#153d3e', fontSize: 22, fontWeight: '800' },
  subtitle: { color: '#385958', fontSize: 13 },
  button: { minHeight: 44, justifyContent: 'center', borderRadius: 12, backgroundColor: '#164e4c', paddingHorizontal: 12 },
  buttonText: { color: '#fff', fontWeight: '700' },
  mapFrame: { flex: 1, backgroundColor: '#e4efea' },
  map: { flex: 1 },
  controls: { position: 'absolute', top: 12, right: 12 },
  marker: { maxWidth: 140, borderRadius: 12, borderWidth: 2, borderColor: '#fff', backgroundColor: '#193e63', paddingHorizontal: 7, paddingVertical: 3 },
  markerText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  self: { backgroundColor: '#087657' },
  stale: { backgroundColor: '#667383' },
  meet: { backgroundColor: '#874620' },
  footer: { paddingHorizontal: 16, paddingVertical: 10, gap: 3 },
  credit: { color: '#516d69', fontSize: 10 },
});
