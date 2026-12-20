/**
 * Environment-based AWS backend configuration.
 * Never hardcode AWS credentials, secret keys, or passwords.
 * Lambda receives IAM permissions automatically from its Execution Role.
 */
export const awsConfig = {
  region: process.env.AWS_REGION || 'ap-south-1',
  tables: {
    users: process.env.USERS_TABLE || 'ParkSmartUsers',
    locations: process.env.LOCATIONS_TABLE || 'ParkSmartLocations',
    slots: process.env.SLOTS_TABLE || 'ParkSmartSlots',
    reservations: process.env.RESERVATIONS_TABLE || 'ParkSmartReservations',
    waitlist: process.env.WAITLIST_TABLE || 'ParkSmartWaitlist',
    notifications: process.env.NOTIFICATIONS_TABLE || 'ParkSmartNotifications',
    safetyReports: process.env.SAFETY_REPORTS_TABLE || 'ParkSmartSafetyReports',
    parkedVehicles: process.env.PARKED_VEHICLES_TABLE || 'ParkSmartParkedVehicles',
    activity: process.env.ACTIVITY_TABLE || 'ParkSmartActivity'
  },
  snsTopicArn: process.env.SNS_NOTIFICATIONS_TOPIC_ARN || '',
  kvsStreamArnPrefix: process.env.KVS_STREAM_ARN_PREFIX || '',
  iotTopicPrefix: process.env.IOT_TOPIC_PREFIX || 'parksmart/zones',
  arrivalWindowMinutes: Number.parseInt(
    process.env.ARRIVAL_WINDOW_MINUTES || '30',
    10
  ),
  allowedOrigins: (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin && origin !== '*'),
  adminGroupName: process.env.COGNITO_ADMIN_GROUP || 'Admins',
  sagemakerEndpointName: process.env.SAGEMAKER_FESTCAST_ENDPOINT || ''
}
