/**
 * The hero's code: the fast inverse square root from Quake III Arena,
 * quoted unchanged from id Software's GPL-2.0 source release
 * (github.com/id-Software/Quake-III-Arena, code/game/q_math.c, lines 547–590).
 */
export const QUAKE = {
  repo: "id-Software/Quake-III-Arena",
  path: "code/game/q_math.c",
  license: "GPL-2.0",
  first: 547,
  code: "\n#if !idppc\n/*\n** float q_rsqrt( float number )\n*/\nfloat Q_rsqrt( float number )\n{\n\tlong i;\n\tfloat x2, y;\n\tconst float threehalfs = 1.5F;\n\n\tx2 = number * 0.5F;\n\ty  = number;\n\ti  = * ( long * ) &y;\t\t\t\t\t\t// evil floating point bit level hacking\n\ti  = 0x5f3759df - ( i >> 1 );               // what the fuck?\n\ty  = * ( float * ) &i;\n\ty  = y * ( threehalfs - ( x2 * y * y ) );   // 1st iteration\n//\ty  = y * ( threehalfs - ( x2 * y * y ) );   // 2nd iteration, this can be removed\n\n#ifndef Q3_VM\n#ifdef __linux__\n\tassert( !isnan(y) ); // bk010122 - FPE?\n#endif\n#endif\n\treturn y;\n}\n\nfloat Q_fabs( float f ) {\n\tint tmp = * ( int * ) &f;\n\ttmp &= 0x7FFFFFFF;\n\treturn * ( float * ) &tmp;\n}\n#endif\n\n//============================================================\n\n/*\n===============\nLerpAngle\n\n===============\n*/\nfloat LerpAngle (float from, float to, float frac) {\n\tfloat\ta;",
};
