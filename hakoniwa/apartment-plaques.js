import * as THREE from 'three';

export function makeApartmentPlaque({name,address}, buildingId, edge, entranceTop) {
  const width = Math.min(3.2, edge.len - 0.6);
  if (width < 2) return null;
  const height = 0.6;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#e8e5dc';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#4d645e';
  ctx.lineWidth = 2;
  ctx.strokeRect(6, 6, 500, 116);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(56, 78);
  ctx.lineTo(456, 78);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#253f39';
  const font = '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR",sans-serif';
  ctx.font = `700 50px ${font}`;
  ctx.fillText(name, 256, 48, 442);
  ctx.font = `500 27px ${font}`;
  ctx.fillText(address, 256, 101, 442);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const plaque = new THREE.Group();
  plaque.name = 'Apartment address plaque';
  plaque.userData = {buildingId, name, address};
  const backing = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, 0.09),
    new THREE.MeshStandardMaterial({color: '#36413d', roughness: 0.67})
  );
  backing.castShadow = true;
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(width - 0.04, height - 0.04),
    new THREE.MeshStandardMaterial({map, roughness: 0.76})
  );
  face.position.z = 0.046;
  face.receiveShadow = true;
  plaque.add(backing, face);
  plaque.rotation.y = Math.atan2(edge.nx, edge.nz);
  plaque.position.set(
    (edge.a[0] + edge.b[0]) / 2 + edge.nx * 0.044,
    entranceTop - height / 2 - 0.25,
    (edge.a[1] + edge.b[1]) / 2 + edge.nz * 0.044
  );
  return plaque;
}
