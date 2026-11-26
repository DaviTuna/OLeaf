const path=require('node:path');
process.env.OLEAF_OPTIMIZATION_TEST='1';
process.env.OLEAF_FINAL_OUTPUT??=path.resolve(__dirname,'../../../outputs/oleaf-optimization');
require('./verify-oleaf-gameplay-final.cjs');
