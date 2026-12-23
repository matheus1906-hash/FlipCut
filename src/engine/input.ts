import { ALL_FORMATS, BlobSource, Input } from 'mediabunny';

export const openInput = (file: Blob) => new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
