import { Router } from 'express';

import * as trucoInternal from '../controllers/trucoInternalController';
import { trucoServiceAuth } from '../middlewares/trucoServiceAuth';

const router = Router();

router.use(trucoServiceAuth);

router.post('/reserve', trucoInternal.reserve);
router.post('/release', trucoInternal.release);
router.post('/capture', trucoInternal.capture);
router.post('/settle', trucoInternal.settle);
router.post('/refund-match', trucoInternal.refundMatchHandler);

router.get('/users', trucoInternal.searchUsersByUsername);
router.get('/users/:id', trucoInternal.getUserById);

export default router;