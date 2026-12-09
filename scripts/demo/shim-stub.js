const no = () => { throw new Error('체험판에서는 ZIP 내려받기를 지원하지 않습니다.'); };
export class ZipFile { constructor() { no(); } }
const compression = () => (req, res, next) => next();
compression.filter = () => false;
export default compression;
