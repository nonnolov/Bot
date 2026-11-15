import { SlashCommandBuilder, SlashCommandSubcommandBuilder, PermissionFlagsBits, ChannelType } from 'discord.js';
const base=(name:string,description:string,permission:bigint|null)=>new SlashCommandBuilder().setName(name).setDescription(description).setDefaultMemberPermissions(permission).setDMPermission(false);

function quizQuestionOptions(x:SlashCommandSubcommandBuilder){
 x.addStringOption(o=>o.setName('รหัส').setDescription('รหัสคำถาม ไม่ซ้ำกัน').setRequired(true).setMaxLength(64))
  .addStringOption(o=>o.setName('หมวด').setDescription('หมวดคำถาม').setRequired(true).setMaxLength(60))
  .addStringOption(o=>o.setName('คำถาม').setDescription('ข้อความคำถาม').setRequired(true).setMaxLength(500));
 for(const letter of ['a','b','c','d'])x.addStringOption(o=>o.setName(letter).setDescription(`คำตอบ ${letter.toUpperCase()}`).setRequired(true).setMaxLength(150));
 return x.addStringOption(o=>o.setName('เฉลย').setDescription('คำตอบที่ถูกต้อง').setRequired(true).addChoices(...['a','b','c','d'].map(value=>({name:value.toUpperCase(),value}))));
}
export const commands=[
 base('โอนเหรียญ','โอนเหรียญปันสุขให้สมาชิกโดยไม่มีค่าธรรมเนียม',null).addUserOption(x=>x.setName('สมาชิก').setDescription('ผู้รับเหรียญในเซิร์ฟเวอร์').setRequired(true)).addIntegerOption(x=>x.setName('จำนวน').setDescription('จำนวนเหรียญที่ต้องการโอน').setRequired(true).setMinValue(1).setMaxValue(1000000000)),
 base('รายการควิซค้าง','ดูยศและประกาศควิซที่ต้องตรวจสอบ',PermissionFlagsBits.Administrator).addIntegerOption(x=>x.setName('หน้า').setDescription('หน้าละ 5 รายการ').setMinValue(1)),
 base('จัดการยศควิซค้าง','จัดการหลังตรวจสอบยศใน Discord แล้ว',PermissionFlagsBits.Administrator)
  .addStringOption(x=>x.setName('รหัส').setDescription('รหัสจากรายการค้าง').setRequired(true))
  .addStringOption(x=>x.setName('ผล').setDescription('ยืนยันผลหลังตรวจสอบ').setRequired(true).addChoices({name:'ทำสำเร็จแล้ว',value:'done'},{name:'ยังไม่สำเร็จ ลองใหม่',value:'retry'})),
 base('จัดการประกาศควิซค้าง','จัดการหลังตรวจสอบห้องประกาศแล้ว',PermissionFlagsBits.Administrator)
  .addStringOption(x=>x.setName('รอบ').setDescription('เลขรอบจากรายการค้าง').setRequired(true))
  .addStringOption(x=>x.setName('ผล').setDescription('ยืนยันผลหลังตรวจสอบ').setRequired(true).addChoices({name:'ประกาศแล้ว',value:'sent'},{name:'ยังไม่ประกาศ ลองใหม่',value:'retry'})),
 base('ปิดควิซ','ปิดระบบหลังจบรอบวันอาทิตย์และแจกรางวัลรอบสุดท้าย',null),
 base('เปิดควิซ','เปิดระบบควิซหรือยกเลิกการตั้งเวลาปิด',null),
 base('ควิซ','เล่นเกมตอบคำถามส่วนตัว',null),
 base('คะแนนควิซ','ดูคะแนนและอันดับส่วนตัว',null),
 base('ตั้งค่าควิซ','ตั้งห้องตู้เกม ตารางคะแนน และประกาศผล',null)
  .addChannelOption(x=>x.setName('ห้องตู้').setDescription('ห้องตู้เกม').addChannelTypes(ChannelType.GuildText).setRequired(true))
  .addChannelOption(x=>x.setName('ห้องอันดับ').setDescription('ห้องตารางคะแนน').addChannelTypes(ChannelType.GuildText).setRequired(true))
  .addChannelOption(x=>x.setName('ห้องผล').setDescription('ห้องประกาศผลรายสัปดาห์').addChannelTypes(ChannelType.GuildText).setRequired(true)),
 base('รางวัลควิซ','ตั้งรางวัลอันดับ 1 ถึง 10',null)
  .addSubcommand(x=>x.setName('ตั้งค่า').setDescription('แทนที่รางวัลของอันดับนี้')
   .addIntegerOption(o=>o.setName('อันดับ').setDescription('อันดับ 1 ถึง 10').setRequired(true).setMinValue(1).setMaxValue(10))
   .addNumberOption(o=>o.setName('แต้ม').setDescription('แต้มปันสุข ทศนิยมไม่เกิน 3 ตำแหน่ง').setMinValue(0).setMaxValue(1000000))
   .addRoleOption(o=>o.setName('ยศถาวร').setDescription('ยศถาวร'))
   .addRoleOption(o=>o.setName('ยศสัปดาห์').setDescription('ยศประจำสัปดาห์')))
  .addSubcommand(x=>x.setName('ลบ').setDescription('ลบรางวัลอันดับนี้').addIntegerOption(o=>o.setName('อันดับ').setDescription('อันดับ 1 ถึง 10').setRequired(true).setMinValue(1).setMaxValue(10))),
 base('คำถามควิซ','จัดการคลังคำถาม',null)
  .addSubcommand(x=>x.setName('รายการ').setDescription('ดูรายการคำถามหรือรายละเอียดตามรหัส')
   .addIntegerOption(o=>o.setName('หน้า').setDescription('หน้าละ 10 ข้อ').setMinValue(1))
   .addStringOption(o=>o.setName('รหัส').setDescription('รหัสเพื่อดูคำถามและเฉลย')))
  .addSubcommand(x=>quizQuestionOptions(x.setName('เพิ่ม').setDescription('เพิ่มคำถามใหม่')))
  .addSubcommand(x=>quizQuestionOptions(x.setName('แก้ไข').setDescription('แทนที่คำถามเดิม')))
  .addSubcommand(x=>x.setName('ลบ').setDescription('ลบคำถามตามรหัส').addStringOption(o=>o.setName('รหัส').setDescription('รหัสคำถาม').setRequired(true))),

 base('ลอตเตอรี่','ตรวจลอตเตอรี่และผลล่าสุด',null),
 base('สร้างตู้ลอตเตอรี่','สร้างตู้ลอตเตอรี่ในห้องที่เลือก',null).addChannelOption(x=>x.setName('ห้อง').setDescription('ห้องที่จะวางตู้ลอตเตอรี่').addChannelTypes(ChannelType.GuildText).setRequired(true)),
 base('ตั้งค่าลอตเตอรี่','ตั้งห้องประกาศ ราคา และรางวัลลอตเตอรี่',null)
  .addChannelOption(x=>x.setName('ห้องประกาศ').setDescription('ห้องประกาศผลลอตเตอรี่').addChannelTypes(ChannelType.GuildText).setRequired(true))
  .addIntegerOption(x=>x.setName('ราคา').setDescription('เหรียญต่อใบ').setMinValue(1).setMaxValue(1000000))
  .addIntegerOption(x=>x.setName('รางวัล').setDescription('แต้มต่อใบที่ถูกรางวัล').setMinValue(1).setMaxValue(1000000)),
 base('รายการลอตเตอรี่ค้าง','ดูงวดที่รอตรวจสอบ',PermissionFlagsBits.Administrator).addStringOption(x=>x.setName('หลังงวด').setDescription('วันที่หน้าก่อน YYYY-MM-DD')),
 base('จัดการลอตเตอรี่ค้าง','ยืนยันหรือส่งประกาศใหม่หลังตรวจสอบ',PermissionFlagsBits.Administrator)
  .addStringOption(x=>x.setName('งวด').setDescription('วันที่งวด YYYY-MM-DD').setRequired(true))
  .addStringOption(x=>x.setName('ผล').setDescription('ตรวจสอบห้องประกาศก่อนเลือก').setRequired(true).addChoices({name:'ยืนยันว่าประกาศแล้ว',value:'sent'},{name:'ยังไม่ประกาศ ให้ลองส่งใหม่',value:'retry'})),
 base('กู้ลอตเตอรี่งวด','จัดการข้อมูลในไฟล์สำรองหลังตรวจสอบ',PermissionFlagsBits.Administrator)
  .addStringOption(x=>x.setName('งวด').setDescription('วันที่งวด YYYY-MM-DD').setRequired(true))
  .addStringOption(x=>x.setName('ผล').setDescription('ตรวจผลเดิมก่อนเลือก').setRequired(true).addChoices({name:'ยืนยันเลขเดิมที่ตรวจสอบแล้ว',value:'confirm'},{name:'คืนเหรียญผู้ซื้อ',value:'refund'},{name:'เปิดรับซื้อต่อก่อนถึงเวลาออกผล',value:'reopen'}))
  .addStringOption(x=>x.setName('รับทราบ').setDescription('รายการหลังสำรองอาจหาย ต้องตรวจสอบเอง').setRequired(true).addChoices({name:'ตรวจสอบรายการหลังสำรองด้วยตนเองแล้ว',value:'checked'}))
  .addStringOption(x=>x.setName('เลขเดิม').setDescription('เลขสองหลักเมื่อเลือกยืนยัน').setMinLength(2).setMaxLength(2)),
 base('รับทราบหวยข้อมูลหาย','รับทราบงวดที่ไม่มีข้อมูลในไฟล์สำรอง',PermissionFlagsBits.Administrator)
  .addStringOption(x=>x.setName('งวด').setDescription('วันที่งวด YYYY-MM-DD').setRequired(true))
  .addStringOption(x=>x.setName('รับทราบ').setDescription('ตรวจสอบยอดหลังสำรองด้วยตนเองแล้ว').setRequired(true).addChoices({name:'ตรวจสอบและจัดการข้อมูลที่หายแล้ว',value:'checked'})),
 base('ตั้งค่ากาชา','ตั้งห้องตู้กาชา ห้องผลสุ่ม และห้องรายการยศ',null)
  .addChannelOption(x=>x.setName('ห้องตู้').setDescription('ห้องวางตู้กาชา').addChannelTypes(ChannelType.GuildText).setRequired(true))
  .addChannelOption(x=>x.setName('ห้องผลสุ่ม').setDescription('ห้องประกาศผลสุ่ม').addChannelTypes(ChannelType.GuildText).setRequired(true))
  .addChannelOption(x=>x.setName('ห้องรายการยศ').setDescription('ห้องรายการยศ').addChannelTypes(ChannelType.GuildText).setRequired(true)),
 base('ตั้งค่าทียร์','สร้างหรือเปลี่ยนเรทและลำดับของ Tier',null)
  .addStringOption(x=>x.setName('ชื่อ').setDescription('ชื่อ Tier').setRequired(true).setMaxLength(40))
  .addNumberOption(x=>x.setName('โอกาส').setDescription('เรทเปอร์เซ็นต์ เช่น 15').setRequired(true).setMinValue(0).setMaxValue(100))
  .addIntegerOption(x=>x.setName('ลำดับ').setDescription('ลำดับความหายาก ตัวเลขมากคือหายาก').setRequired(true).setMinValue(0).setMaxValue(100)).addBooleanOption(x=>x.setName('อนุญาตสิทธิ์').setDescription('อนุญาตยศที่มีสิทธิ์ทุกชนิด รวม Administrator')).addIntegerOption(x=>x.setName('จำกัดคน').setDescription('ผู้ถือยศรวมทั้ง Tier สูงสุดกี่คน ใส่ 0 เพื่อไม่จำกัด').setMinValue(0).setMaxValue(1000000)),
 base('ลบทียร์','ลบ Tier และนำยศใน Tier ออกจากตู้',null).addStringOption(x=>x.setName('ชื่อ').setDescription('ชื่อ Tier').setRequired(true)),
 base('ตั้งยศกาชา','เลือกหลายยศเพื่อเพิ่มไปยัง Tier',null).addStringOption(x=>x.setName('เทียร์').setDescription('ชื่อ Tier').setRequired(true)),
 base('ลบยศกาชา','นำยศออกจากตู้กาชา',null).addRoleOption(x=>x.setName('ยศ').setDescription('ยศรางวัล').setRequired(true)),
 base('ตั้งราคากาชา','กำหนดราคาเหรียญต่อการสุ่ม',null).addIntegerOption(x=>x.setName('ราคา').setDescription('จำนวนเหรียญ').setRequired(true).setMinValue(1).setMaxValue(1000000000)),
 base('ตั้งการันตีกาชา','กำหนดจำนวนครั้งและ Tier ขั้นต่ำสำหรับการันตี',null).addStringOption(x=>x.setName('เทียร์').setDescription('Tier ขั้นต่ำ').setRequired(true)).addIntegerOption(x=>x.setName('ครั้ง').setDescription('การันตีภายในจำนวนครั้ง').setRequired(true).setMinValue(1).setMaxValue(1000)),
 base('รายการกาชาค้าง','ดูรายการสุ่มที่ต้องตรวจสอบ',PermissionFlagsBits.Administrator).addStringOption(x=>x.setName('เริ่มหลัง').setDescription('รหัสรายการสุดท้ายของหน้าก่อน')),
 base('จัดการกาชาค้าง','จัดการรายการหลังตรวจสอบ Discord',PermissionFlagsBits.Administrator).addStringOption(x=>x.setName('รหัส').setDescription('รหัสรายการกาชาค้าง').setRequired(true)).addStringOption(x=>x.setName('ผล').setDescription('ผลหลังตรวจสอบรายการ').setRequired(true).addChoices({name:'ยืนยันผลที่ประกาศแล้ว',value:'confirm'},{name:'ประกาศผลที่ได้รับยศใหม่',value:'announce'},{name:'ประกาศผลที่มียศอยู่แล้ว',value:'announce_duplicate'},{name:'คืนเหรียญเมื่อยืนยันว่าไม่ได้รับยศ',value:'refund'})),
 base('รีเซ็ตข้อความกาชา','รีเซ็ตหลังตรวจสอบและลบข้อความเดิมด้วยตนเอง',PermissionFlagsBits.Administrator).addStringOption(x=>x.setName('ชนิด').setDescription('ข้อความที่ตรวจสอบและลบแล้ว').setRequired(true).addChoices({name:'ตู้กาชา',value:'panel'},{name:'รายการยศ',value:'list'})),
 base('เพิ่มแต้ม','เพิ่มแต้มปันสุขให้สมาชิก',null).addUserOption(x=>x.setName('สมาชิก').setDescription('สมาชิกที่ได้รับแต้ม').setRequired(true)).addNumberOption(x=>x.setName('จำนวน').setDescription('จำนวนแต้ม ตั้งแต่ 0.001 ถึง 1000000').setRequired(true).setMinValue(0.001).setMaxValue(1000000)),
 base('แต้ม','ดูแต้ม เหรียญ และเวลาพูดคุยสะสม',null),
 base('ตั้งห้องประกาศอีเว้น','ตั้งห้องข้อความสำหรับประกาศอีเวนต์',null).addChannelOption(x=>x.setName('ห้อง').setDescription('ห้องประกาศอีเวนต์').addChannelTypes(ChannelType.GuildText).setRequired(true)),
 base('อีเว้น','เปิดอีเวนต์คูณแต้มเสียงชั่วคราว',null).addNumberOption(x=>x.setName('ตัวคูณ').setDescription('ตัวคูณตั้งแต่ 1 ถึง 10 ทศนิยมไม่เกิน 2 ตำแหน่ง').setRequired(true).setMinValue(1).setMaxValue(10)).addNumberOption(x=>x.setName('คูณกล้อง').setDescription('ตัวคูณเพิ่มเมื่อเปิดกล้องหรือแชร์หน้าจอ').setRequired(true).setMinValue(1).setMaxValue(10)).addStringOption(x=>x.setName('ระยะเวลา').setDescription('เช่น 30m, 2h หรือ 2d สูงสุด 30 วัน').setRequired(true)).addRoleOption(x=>x.setName('ยศแจ้งเตือน').setDescription('เลือกยศที่จะแท็กในประกาศ (ไม่บังคับ)')),
 base('จบอีเว้น','จบอีเวนต์คูณแต้มทันที',null),
 base('ตั้งค่าอัตราแต้ม','ตั้งอัตราแต้มที่ได้รับต่อชั่วโมง',null).addNumberOption(x=>x.setName('แต้มต่อชั่วโมง').setDescription('ตั้งได้ตั้งแต่ 0 ถึง 1000 ทศนิยมไม่เกิน 3 ตำแหน่ง').setRequired(true).setMinValue(0).setMaxValue(1000)),
 ...(['ตั้งยศผู้ดูแล','ลบยศผู้ดูแล'] as const).map(name=>base(name,'จัดการยศที่ตั้งค่าบอทได้',PermissionFlagsBits.Administrator).addRoleOption(x=>x.setName('ยศ').setDescription('ยศผู้ดูแลบอท').setRequired(true))),
 base('ตั้งค่ารับสมัครทีมงาน','ตั้งแผงรับสมัคร หมวด และยศทีมงาน',null).addChannelOption(x=>x.setName('ห้องปุ่ม').setDescription('ห้องแผงรับสมัคร').addChannelTypes(ChannelType.GuildText).setRequired(true)).addChannelOption(x=>x.setName('หมวดสมัคร').setDescription('หมวดสร้างห้องผู้สมัคร').addChannelTypes(ChannelType.GuildCategory).setRequired(true)).addRoleOption(x=>x.setName('ยศทีมงาน').setDescription('ยศทีมงานที่เห็นห้องสมัคร').setRequired(true)).addChannelOption(x=>x.setName('หมวดเก็บ').setDescription('หมวดเก็บห้องที่ปิดแล้ว (ไม่บังคับ)').addChannelTypes(ChannelType.GuildCategory)).addChannelOption(x=>x.setName('ห้องประกาศผล').setDescription('ห้องประกาศผลการสมัคร').addChannelTypes(ChannelType.GuildText)).addRoleOption(x=>x.setName('ยศทีมงาน2').setDescription('ยศทีมงานเพิ่มเติมที่เห็นและจัดการห้องสมัคร')).addRoleOption(x=>x.setName('ยศทีมงาน3').setDescription('ยศทีมงานเพิ่มเติมที่เห็นและจัดการห้องสมัคร')).addRoleOption(x=>x.setName('ยศทีมงาน4').setDescription('ยศทีมงานเพิ่มเติมที่เห็นและจัดการห้องสมัคร')).addRoleOption(x=>x.setName('ยศทีมงาน5').setDescription('ยศทีมงานเพิ่มเติมที่เห็นและจัดการห้องสมัคร')),
 base('ตั้งค่าชวนลงห้อง','ตั้งแผง ห้องชวน และยศแจ้งเตือน',null).addChannelOption(x=>x.setName('ห้องปุ่ม').setDescription('ห้องข้อความสำหรับแผงปุ่ม').addChannelTypes(ChannelType.GuildText).setRequired(true)).addChannelOption(x=>x.setName('ห้องชวน').setDescription('ห้องข้อความสำหรับประกาศชวน').addChannelTypes(ChannelType.GuildText).setRequired(true)).addRoleOption(x=>x.setName('ยศแจ้งเตือน').setDescription('ยศที่ต้องการแท็กเวลาชวน').setRequired(true)),
 base('ตั้งค่าฝากบอก','สร้างแผงฝากบอกและเลือกห้อง',null)
  .addChannelOption(x=>x.setName('ห้องปุ่ม').setDescription('ห้องสำหรับแผงปุ่ม').addChannelTypes(ChannelType.GuildText).setRequired(true))
  .addChannelOption(x=>x.setName('ห้องข้อความ').setDescription('ห้องแสดงข้อความฝากบอก').addChannelTypes(ChannelType.GuildText).setRequired(true))
  .addChannelOption(x=>x.setName('ห้องทีมงาน').setDescription('ห้อง Log ผู้ฝากบอก').addChannelTypes(ChannelType.GuildText).setRequired(true)),
 base('ตั้งค่า','ตั้งค่าห้องแจ้งเตือน',null).addChannelOption(x=>x.setName('ห้องล็อก').setDescription('ห้อง Log').addChannelTypes(ChannelType.GuildText).setRequired(true)),
 base('ตั้งยศลงโทษ','เพิ่มยศที่อนุญาตให้ลงโทษ',null).addRoleOption(x=>x.setName('ยศ').setDescription('ยศลงโทษ').setRequired(true)),
 ...(['ตั้งยศทีมงาน','ลบยศทีมงาน'] as const).map(name=>base(name,'จัดการยศทีมงานที่ใช้บอทได้',null)),
 base('ตั้งค่าห้องหมดโทษ','ตั้งห้องแจ้งโทษหมดอายุแยก',null).addChannelOption(x=>x.setName('ห้อง').setDescription('ห้องแจ้งโทษหมดอายุ').addChannelTypes(ChannelType.GuildText).setRequired(true)),
 base('ตั้งห้องเรียกตัว','ตั้งห้องข้อความสำหรับส่งหมายเรียก',null).addChannelOption(x=>x.setName('ห้อง').setDescription('ห้องข้อความสำหรับส่งหมายเรียก').addChannelTypes(ChannelType.GuildText).setRequired(true)),
 base('รายการค้าง','ดูรายการที่ต้องตรวจสอบ',PermissionFlagsBits.Administrator),
 base('จัดการรายการค้าง','ยืนยันหรือยกเลิกรายการที่ตรวจสอบแล้ว',PermissionFlagsBits.Administrator).addStringOption(x=>x.setName('รหัส').setDescription('รหัสรายการจาก /รายการค้าง').setRequired(true)).addStringOption(x=>x.setName('ผล').setDescription('ผลการตรวจสอบ').setRequired(true).addChoices({name:'ยืนยันว่า Discord ดำเนินการแล้ว',value:'confirm'},{name:'ยกเลิกรายการ',value:'cancel'})),
 base('เรียก','ส่งหมายเรียกสมาชิก',PermissionFlagsBits.ModerateMembers).addUserOption(x=>x.setName('ผู้ใช้').setDescription('ผู้ถูกเรียก').setRequired(true)),
 base('ลงโทษ','จัดการการลงโทษ',null).addUserOption(x=>x.setName('ผู้ใช้').setDescription('สมาชิก').setRequired(true)),
 base('ประวัติ','ดูประวัติการลงโทษ',PermissionFlagsBits.ModerateMembers).addStringOption(x=>x.setName('ไอดี').setDescription('Discord user ID').setRequired(true))
];
